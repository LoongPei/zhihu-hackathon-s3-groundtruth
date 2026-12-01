import crypto from "node:crypto";
import { reportCache } from "@/lib/cache";
import { callLlm, extractJsonObject } from "@/lib/llm/client";
import {
  fetchQuestionAnswers,
  formatUnixDate,
  isLiveModeConfigured,
  searchGlobal,
  searchZhihu,
  stripHtmlTags,
  ZhihuApiError,
  type RawQuestionAnswerItem,
  type RawZhihuSearchItem,
} from "@/lib/zhihu/client";
import type {
  ClaimAudit,
  EvidenceItem,
  FlipAxis,
  SignalFunnel,
  VerdictType,
  VerifyReport,
  VerifyStreamEvent,
} from "@/lib/types";

interface Stage1Plan {
  topicTitle: string;
  claims: Array<{ id: string; claimText: string; sourceSpan?: string }>;
  flipAxes: FlipAxis[];
  zhihuQueries: string[];
  globalQueries: string[];
}

interface Stage3AuditOutput {
  executiveVerdict: string;
  claims: Array<{
    id: string;
    globalStance: string;
    zhihuReality: string;
    verdict: VerdictType;
    confidence: "high" | "medium" | "low";
    keyNuance: string;
    evidenceIds: string[];
    conditionOverrides?: Array<{
      axisId: string;
      whenOptionId: string;
      newVerdict: VerdictType;
      overrideNote: string;
      triggerEvidenceId?: string;
    }>;
  }>;
  hiddenGems?: Array<{ id: string; reason: string }>;
  evidenceOverrides?: Array<{
    id: string;
    excerpt?: string;
    commentCounterpoint?: string;
  }>;
}

const VALID_VERDICTS = new Set<VerdictType>([
  "supported",
  "conditional",
  "debunked",
  "outdated",
  "insufficient",
]);

const NOISE_KEYWORDS = [
  "加微信",
  "私信领取",
  "点击下方卡片",
  "关注我每天分享",
  "限时优惠券",
  "推广合作",
  "训练营免费领",
];

function sanitizeVerdict(val: unknown): VerdictType {
  if (typeof val === "string" && VALID_VERDICTS.has(val as VerdictType)) {
    return val as VerdictType;
  }
  return "conditional";
}

function isZhihuUrl(url: string): boolean {
  return /(^https?:\/\/)?([^/]+\.)?zhihu\.com\b/i.test(url);
}

function extractZhihuQuestionUrl(input: string): string | null {
  const match = input.match(/https?:\/\/(?:www\.)?zhihu\.com\/question\/\d+/i);
  return match ? match[0] : null;
}

function normalizeUrlKey(url: string): string {
  const answerMatch = url.match(/zhihu\.com\/(?:question\/\d+\/)?answer\/(\d+)/i);
  if (answerMatch) return `zhihu:answer:${answerMatch[1]}`;
  const articleMatch = url.match(/zhuanlan\.zhihu\.com\/p\/(\d+)/i);
  if (articleMatch) return `zhihu:article:${articleMatch[1]}`;
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`.replace(/\/+$/, "");
  } catch {
    return url.trim();
  }
}

function buildFallbackPlan(inputRaw: string): Stage1Plan {
  const shortTopic = inputRaw.replace(/\s+/g, " ").trim().slice(0, 36);
  return {
    topicTitle: shortTopic || "决策核验",
    claims: [
      { id: "c1", claimText: `主流宣传关于「${shortTopic}」的核心优势在真实使用中是否成立` },
      { id: "c2", claimText: `长期使用或落地后的隐性成本、维护开销与踩坑风险` },
      { id: "c3", claimText: `对比同类替代方案时，真实性价比与适用边界条件` },
    ],
    flipAxes: [
      {
        id: "budget",
        label: "预算与资源约束",
        defaultOptionId: "tight",
        options: [
          { id: "tight", label: "预算敏感 / 追求稳妥", description: "容错率低，优先规避隐性成本" },
          { id: "flexible", label: "预算充足 / 追求上限", description: "愿意为体验或性能支付溢价" },
        ],
      },
      {
        id: "depth",
        label: "使用强度与场景",
        defaultOptionId: "heavy",
        options: [
          { id: "light", label: "轻度尝鲜 / 常规场景", description: "使用频率较低，需求简单" },
          { id: "heavy", label: "高频主力 / 生产刚需", description: "重度依赖，稳定性优先级最高" },
        ],
      },
    ],
    zhihuQueries: [`${shortTopic} 实测 踩坑`, `${shortTopic} 真实体验 劝退 对比`],
    globalQueries: [`${shortTopic} 官方参数 评测`],
  };
}

async function runStage1Plan(inputRaw: string): Promise<Stage1Plan> {
  const systemPrompt = `你是「知尺 ZhiVerify」现实世界同行评审引擎的规划器。
你的职责是将用户输入的任意决策问题、产品宣传文案、技术选型诉求或热榜话题，拆解为可证伪的核心主张（Claims）、决定结论反转的关键个人条件（FlipAxes）和双源搜索词。
严格只输出一个合法 JSON 对象，不要包含任何 Markdown 代码块或多余文字。`;

  const userPrompt = `请分析以下用户输入，输出 JSON：
用户输入：
"""
${inputRaw.slice(0, 1200)}
"""

要求：
1. topicTitle：简短有力的核验主题名（10-24字）。
2. claims：提取 3 到 4 条最关键、具体、可被一线经验验证或证伪的主张（id 为 "c1","c2"...）。每条尽量附带 sourceSpan：如果用户输入是一段宣传/文案/描述，填入原文中直接对应这条主张的连续原句片段（6-32字，须逐字出自用户输入），否则留空字符串。
3. flipAxes：提取 2 到 3 个最容易导致最终决策反转的个人处境/约束维度（如预算、团队规模、使用频率、通勤距离、容错率），每个维度给出 2-3 个互斥选项（id 用简洁英文，defaultOptionId 选最常见的默认档）。
4. zhihuQueries：2 条最适合知乎站内搜索的中文查询词，专门挖掘一线实测、踩坑、劝退、长期复盘、边界条件（不要带 site: 语法，每条不超过 22 字）。
5. globalQueries：1 到 2 条适合全网搜索的查询词，用于获取官网规格、主流宣传口径或公开评测（每条不超过 22 字）。

严格返回如下 JSON 结构：
{
  "topicTitle": "...",
  "claims": [{"id": "c1", "claimText": "...", "sourceSpan": "..."}],
  "flipAxes": [
    {
      "id": "axis_1",
      "label": "维度名",
      "defaultOptionId": "opt_a",
      "options": [
        {"id": "opt_a", "label": "选项A", "description": "简短说明"},
        {"id": "opt_b", "label": "选项B", "description": "简短说明"}
      ]
    }
  ],
  "zhihuQueries": ["...", "..."],
  "globalQueries": ["..."]
}`;

  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      22000
    );
    const parsed = extractJsonObject<Partial<Stage1Plan>>(res.content);
    const fallback = buildFallbackPlan(inputRaw);

    const claims =
      Array.isArray(parsed.claims) && parsed.claims.length >= 2
        ? parsed.claims.slice(0, 5).map((c, idx) => {
            const rawSpan = typeof c.sourceSpan === "string" ? c.sourceSpan.trim() : "";
            const verifiedSpan =
              rawSpan.length >= 4 && inputRaw.includes(rawSpan) ? rawSpan : undefined;
            return {
              id: c.id || `c${idx + 1}`,
              claimText: String(c.claimText || "").trim(),
              sourceSpan: verifiedSpan,
            };
          })
        : fallback.claims;

    const flipAxes =
      Array.isArray(parsed.flipAxes) && parsed.flipAxes.length >= 1
        ? parsed.flipAxes.slice(0, 3).map((axis, idx) => {
            const options =
              Array.isArray(axis.options) && axis.options.length >= 2
                ? axis.options.slice(0, 3).map((o, oi) => ({
                    id: String(o.id || `opt_${oi + 1}`),
                    label: String(o.label || `选项 ${oi + 1}`),
                    description: String(o.description || ""),
                  }))
                : fallback.flipAxes[0].options;
            const validDefault = options.some((o) => o.id === axis.defaultOptionId)
              ? String(axis.defaultOptionId)
              : options[0].id;
            return {
              id: String(axis.id || `axis_${idx + 1}`),
              label: String(axis.label || `决策维度 ${idx + 1}`),
              defaultOptionId: validDefault,
              options,
            };
          })
        : fallback.flipAxes;

    const zhihuQueries =
      Array.isArray(parsed.zhihuQueries) && parsed.zhihuQueries.length > 0
        ? parsed.zhihuQueries.map((q) => String(q).trim()).filter(Boolean).slice(0, 2)
        : fallback.zhihuQueries;

    const globalQueries =
      Array.isArray(parsed.globalQueries) && parsed.globalQueries.length > 0
        ? parsed.globalQueries.map((q) => String(q).trim()).filter(Boolean).slice(0, 2)
        : fallback.globalQueries;

    return {
      topicTitle: String(parsed.topicTitle || fallback.topicTitle).trim(),
      claims,
      flipAxes,
      zhihuQueries,
      globalQueries,
    };
  } catch {
    return buildFallbackPlan(inputRaw);
  }
}

interface CuratedEvidencePool {
  evidences: Record<string, EvidenceItem>;
  zhihuIds: string[];
  globalIds: string[];
  funnel: SignalFunnel;
  quotaNotice?: string;
}

function curateRawItems(
  rawZhihu: RawZhihuSearchItem[],
  rawGlobal: RawZhihuSearchItem[],
  rawQuestionAnswers: RawQuestionAnswerItem[],
  followeeNames: Set<string>,
  quotaNotice?: string
): CuratedEvidencePool {
  const seenUrls = new Set<string>();
  let filteredShort = 0;
  let filteredAd = 0;
  let filteredDuplicate = 0;
  let filteredStale = 0;

  const zhihuCandidates: EvidenceItem[] = [];
  const globalCandidates: EvidenceItem[] = [];
  const twoYearsAgoSec = Math.floor(Date.now() / 1000) - 2 * 365 * 86400;

  const ingestSearchItem = (item: RawZhihuSearchItem, preferSource: "zhihu" | "global") => {
    if (!item?.Url) return;
    const key = normalizeUrlKey(item.Url);
    if (seenUrls.has(key)) {
      filteredDuplicate += 1;
      return;
    }
    seenUrls.add(key);

    const text = stripHtmlTags(item.ContentText || "");
    if (text.length < 55) {
      filteredShort += 1;
      return;
    }
    if (NOISE_KEYWORDS.some((kw) => text.includes(kw))) {
      filteredAd += 1;
      return;
    }

    const actualSource: "zhihu" | "global" = isZhihuUrl(item.Url)
      ? "zhihu"
      : preferSource === "zhihu"
      ? "zhihu"
      : "global";

    const editTime = Number(item.EditTime || 0);
    const editDate = formatUnixDate(editTime);
    const isStale = Boolean(editTime > 0 && editTime < twoYearsAgoSec);
    if (isStale) {
      filteredStale += 1;
    }

    const comments = (item.CommentInfoList || [])
      .map((c) => stripHtmlTags(c?.Content || ""))
      .filter((c) => c.length >= 12);

    const votes = typeof item.VoteUpCount === "number" ? item.VoteUpCount : undefined;
    const authority = item.AuthorityLevel ? String(item.AuthorityLevel) : undefined;
    const hasConcreteNumbers = /\d+(?:\.\d+)?\s*(?:%|倍|万|元|k|K|ms|秒|天|小时|kg|GB|G|公里|km|QPS|tokens?)/i.test(
      text
    );

    const isHiddenGemCandidate =
      actualSource === "zhihu" &&
      (votes ?? 999) <= 50 &&
      text.length >= 480 &&
      (authority === "4" || hasConcreteNumbers);

    const authorName = (item.AuthorName || "").trim() || (actualSource === "zhihu" ? "知乎答主" : "站外来源");

    const ev: EvidenceItem = {
      id: "",
      source: actualSource,
      title: stripHtmlTags(item.Title || "无标题"),
      url: item.Url,
      contentType: item.ContentType || (actualSource === "zhihu" ? "Answer" : "Web"),
      authorName,
      authorBadgeText: item.AuthorBadgeText || undefined,
      voteUpCount: votes,
      commentCount: typeof item.CommentCount === "number" ? item.CommentCount : undefined,
      authorityLevel: authority,
      editDate,
      excerpt: text.slice(0, 420) + (text.length > 420 ? "…" : ""),
      verbatimVerified: true,
      rawCharCount: text.length,
      commentCounterpoint: comments[0]?.slice(0, 180),
      isHiddenGem: false,
      hiddenGemReason: isHiddenGemCandidate
        ? `仅 ${votes ?? 0} 赞但正文达 ${text.length} 字且含具体实测数据/细节，属于易被排序淹没的一手长尾好答`
        : undefined,
      isFollowedAuthor: followeeNames.size > 0 && followeeNames.has(authorName),
    };

    if (actualSource === "zhihu") {
      zhihuCandidates.push(ev);
    } else {
      globalCandidates.push(ev);
    }
  };

  for (const item of rawZhihu) ingestSearchItem(item, "zhihu");
  for (const item of rawGlobal) ingestSearchItem(item, "global");

  for (const qa of rawQuestionAnswers) {
    if (!qa?.Url) continue;
    const key = normalizeUrlKey(qa.Url);
    if (seenUrls.has(key)) {
      filteredDuplicate += 1;
      continue;
    }
    seenUrls.add(key);
    const summary = stripHtmlTags(qa.Summary || "");
    if (summary.length < 40) {
      filteredShort += 1;
      continue;
    }
    zhihuCandidates.push({
      id: "",
      source: "zhihu",
      title: "知乎母问题下的一线回答摘要",
      url: qa.Url,
      contentType: qa.ContentType || "Answer",
      authorName: "知乎答主",
      excerpt: summary.slice(0, 420) + (summary.length > 420 ? "…" : ""),
      verbatimVerified: true,
      rawCharCount: summary.length,
    });
  }

  // Score Zhihu items to keep diverse mix of high-authority, hidden-gem candidates, and commented items
  const scoreZhihu = (e: EvidenceItem) => {
    let s = 0;
    if (e.isFollowedAuthor) s += 30;
    if (e.hiddenGemReason) s += 14;
    if (e.commentCounterpoint) s += 12;
    if (e.authorityLevel === "4") s += 12;
    else if (e.authorityLevel === "3") s += 8;
    s += Math.min(Math.log10((e.voteUpCount || 0) + 1) * 6, 18);
    s += Math.min(e.excerpt.length / 80, 6);
    return s;
  };

  zhihuCandidates.sort((a, b) => scoreZhihu(b) - scoreZhihu(a));
  const selectedZhihu = zhihuCandidates.slice(0, 10);
  const selectedGlobal = globalCandidates.slice(0, 6);

  // Selectively crown at most 2 heuristic hidden gems (LLM in Stage 3 can add/refine up to 3 total)
  selectedZhihu
    .filter((e) => Boolean(e.hiddenGemReason))
    .slice(0, 2)
    .forEach((e) => {
      e.isHiddenGem = true;
    });

  const evidences: Record<string, EvidenceItem> = {};
  const zhihuIds: string[] = [];
  const globalIds: string[] = [];

  selectedZhihu.forEach((ev, idx) => {
    const id = `Z${idx + 1}`;
    ev.id = id;
    evidences[id] = ev;
    zhihuIds.push(id);
  });

  selectedGlobal.forEach((ev, idx) => {
    const id = `G${idx + 1}`;
    ev.id = id;
    evidences[id] = ev;
    globalIds.push(id);
  });

  const totalScanned = rawZhihu.length + rawGlobal.length + rawQuestionAnswers.length;
  const retainedEvidence = zhihuIds.length + globalIds.length;
  const filteredNoise = Math.max(0, totalScanned - retainedEvidence);
  const hiddenGemsFound = selectedZhihu.filter((e) => e.isHiddenGem).length;

  const filterReasons: Array<{ label: string; count: number }> = [];
  if (filteredDuplicate > 0) filterReasons.push({ label: "跨源重复去重", count: filteredDuplicate });
  if (filteredAd > 0) filterReasons.push({ label: "疑似引流/软广剔除", count: filteredAd });
  if (filteredShort > 0) filterReasons.push({ label: "信息密度过低/短水贴", count: filteredShort });
  if (filteredStale > 0) filterReasons.push({ label: "两年以上陈旧样本标黄", count: filteredStale });
  const tailPruned = Math.max(0, filteredNoise - filteredDuplicate - filteredAd - filteredShort);
  if (tailPruned > 0) filterReasons.push({ label: "低相关性尾部折裁", count: tailPruned });

  return {
    evidences,
    zhihuIds,
    globalIds,
    funnel: {
      totalScanned,
      zhihuRawCount: rawZhihu.length + rawQuestionAnswers.length,
      globalRawCount: rawGlobal.length,
      filteredNoise,
      retainedEvidence,
      hiddenGemsFound,
      filterReasons,
    },
    quotaNotice,
  };
}

function buildFallbackAudit(
  plan: Stage1Plan,
  pool: CuratedEvidencePool
): Stage3AuditOutput {
  const defaultZhihuIds = pool.zhihuIds.slice(0, 3);
  const defaultGlobalIds = pool.globalIds.slice(0, 2);

  return {
    executiveVerdict:
      pool.zhihuIds.length > 0
        ? `已完成双源取证（召回 ${pool.funnel.totalScanned} 条，保留 ${pool.funnel.retainedEvidence} 条有效证据）。由于结构化推理暂时降级，下方已直接挂载知乎真实一手回答与站外资料供核验。`
        : "当前检索返回的有效实测样本较少，建议更换更具体的关键词，或直接前往知乎发问征集一线经验。",
    claims: plan.claims.map((claim, idx) => {
      const zEv = pool.evidences[pool.zhihuIds[idx % Math.max(pool.zhihuIds.length, 1)]];
      const gEv = pool.evidences[pool.globalIds[idx % Math.max(pool.globalIds.length, 1)]];
      const evIds = [zEv?.id, gEv?.id, ...defaultZhihuIds, ...defaultGlobalIds]
        .filter((x): x is string => Boolean(x))
        .filter((x, i, arr) => arr.indexOf(x) === i)
        .slice(0, 3);

      return {
        id: claim.id,
        globalStance: gEv
          ? `站外资料《${gEv.title}》提到：${gEv.excerpt.slice(0, 120)}`
          : "站外公开资料多强调标称亮点与通用场景。",
        zhihuReality: zEv
          ? `知乎答主 @${zEv.authorName} 实测反馈：${zEv.excerpt.slice(0, 150)}`
          : "暂未检索到足够的知乎一手实测样本，结论待补充。",
        verdict: zEv ? "conditional" : "insufficient",
        confidence: zEv ? "medium" : "low",
        keyNuance: zEv
          ? "请点击右侧证据溯源查看知乎原文具体前提条件。"
          : "社区实测样本不足，建议谨慎验证。",
        evidenceIds: evIds,
        conditionOverrides: [],
      };
    }),
  };
}

async function runStage3Audit(
  inputRaw: string,
  plan: Stage1Plan,
  pool: CuratedEvidencePool
): Promise<Stage3AuditOutput> {
  const allEvList = [...pool.globalIds, ...pool.zhihuIds].map((id) => {
    const e = pool.evidences[id];
    return {
      id: e.id,
      source: e.source,
      title: e.title,
      author: e.authorName,
      badge: e.authorBadgeText || "",
      votes: e.voteUpCount ?? null,
      authority: e.authorityLevel || "",
      date: e.editDate || "",
      excerpt: e.excerpt.slice(0, 320),
      topComment: e.commentCounterpoint || "",
    };
  });

  if (allEvList.length === 0) {
    return buildFallbackAudit(plan, pool);
  }

  const systemPrompt = `你是「知尺 ZhiVerify」现实世界同行评审官。
核心任务：用真实的知乎一线实测证据，对每一条「纸面宣称（Claim）」做严苛的同行评审，并给用户配置可实时切换的「结论反转规则（conditionOverrides）」。
铁律：
1. 只能引用下面给出的证据 ID（如 "Z1"、"G2"），严禁编造任何未提供的证据或事实。
2. 如果检索证据不足以判断某条主张，必须诚实标注 verdict 为 "insufficient"。
3. verdict 只能取以下 5 个值之一："supported"（实测成立）、"conditional"（有隐藏前提）、"debunked"（口径翻车）、"outdated"（信息已过时）、"insufficient"（证据不足）。
4. 严格只输出一个合法 JSON 对象，不要输出任何 Markdown 围栏或解释文字。`;

  const userPrompt = `【用户原始输入】
${inputRaw.slice(0, 600)}

【已拆解的主张列表】
${JSON.stringify(plan.claims)}

【已定义的个人条件反转维度（flipAxes）】
${JSON.stringify(plan.flipAxes)}

【本次真实检索到的双源证据池（G开头=站外全网，Z开头=知乎社区）】
${JSON.stringify(allEvList)}

请输出严格 JSON：
{
  "executiveVerdict": "用两句话一针见血给出整体审稿结论：什么情况下靠谱、什么情况下会踩坑。",
  "claims": [
    {
      "id": "必须对应上方 claims 的 id",
      "globalStance": "全网/官方通常怎么宣称（40-80字）",
      "zhihuReality": "知乎一线答主实测/踩坑到底怎么说，尽量带具体数字或反常识细节（60-120字）",
      "verdict": "supported | conditional | debunked | outdated | insufficient",
      "confidence": "high | medium | low",
      "keyNuance": "一句话点破最关键的隐藏前提或翻车原因（20-45字）",
      "evidenceIds": ["Z1", "G1"],
      "conditionOverrides": [
        {
          "axisId": "必须来自上方 flipAxes[].id",
          "whenOptionId": "必须来自该维度 options[].id（优先写非默认档位，触发明显的结论变化）",
          "newVerdict": "supported | conditional | debunked | outdated",
          "overrideNote": "切换到该处境时，为什么结论会反转（25-55字）",
          "triggerEvidenceId": "Z2"
        }
      ]
    }
  ],
  "hiddenGems": [
    {"id": "Z3", "reason": "简短说明为何这条赞同不算最高但极有价值的知乎回答值得重点打捞（20-40字）"}
  ]
}
注意：请尽量为至少 2-3 条 claim 设计真实合理的 conditionOverrides，让用户切换 flipAxes 选项时能直观看到至少 1-2 个 verdict 发生反转或风险提示升级！`;

  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      35000
    );
    return extractJsonObject<Stage3AuditOutput>(res.content);
  } catch {
    return buildFallbackAudit(plan, pool);
  }
}

export async function runVerifyPipeline(
  inputRaw: string,
  options: {
    bypassCache?: boolean;
    followeeNames?: string[];
    onEvent?: (ev: VerifyStreamEvent) => void;
  } = {}
): Promise<VerifyReport> {
  const startedAt = Date.now();
  const normalizedInput = inputRaw.trim();
  const emit = options.onEvent || (() => {});
  const followeeSet = new Set(options.followeeNames || []);

  const cacheKey = crypto
    .createHash("sha256")
    .update(normalizedInput.toLowerCase())
    .digest("hex")
    .slice(0, 20);

  if (!options.bypassCache) {
    const cached = reportCache.get(cacheKey) as VerifyReport | undefined;
    if (cached) {
      const reportWithTrust: VerifyReport = {
        ...cached,
        cached: true,
        evidences: Object.fromEntries(
          Object.entries(cached.evidences).map(([id, ev]) => [
            id,
            {
              ...ev,
              isFollowedAuthor:
                followeeSet.size > 0 && followeeSet.has(ev.authorName),
            },
          ])
        ),
      };
      emit({ type: "report", report: reportWithTrust });
      return reportWithTrust;
    }
  }

  if (!isLiveModeConfigured()) {
    throw new ZhihuApiError(
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于 Mock 模式，暂无法实时检索。你可以先体验内置精选核验案例。",
      503,
      20001
    );
  }

  // Stage 1: Claim Decomposition & Flip Axes Planning
  emit({
    type: "stage",
    stage: 1,
    message: "正在拆解可证伪主张与决定反转的关键条件…",
    detail: "使用知乎直答接口提取待核验 Claims 与检索策略",
  });

  const plan = await runStage1Plan(normalizedInput);
  emit({
    type: "plan",
    topicTitle: plan.topicTitle,
    claimsPreview: plan.claims,
    flipAxes: plan.flipAxes,
    queries: { zhihu: plan.zhihuQueries, global: plan.globalQueries },
  });

  // Stage 2: Concurrent Dual-Source Retrieval
  emit({
    type: "stage",
    stage: 2,
    message: "双源并发取证中：抓取全网主流口径 × 知乎一线实测…",
    detail: `知乎扩词 ${plan.zhihuQueries.length} 路 + 全网检索 ${plan.globalQueries.length} 路`,
  });

  const questionUrl = extractZhihuQuestionUrl(normalizedInput);
  let quotaNotice: string | undefined;

  const safeFetch = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ZhihuApiError && err.isRateLimit) {
        quotaNotice = "部分接口触发频率限制或当日额度上限，已自动降级为可用数据源。";
      }
      return fallback;
    }
  };

  const [zhihuBatches, globalBatches, questionAnswers] = await Promise.all([
    Promise.all(plan.zhihuQueries.map((q) => safeFetch(() => searchZhihu(q, 8), []))),
    Promise.all(plan.globalQueries.map((q) => safeFetch(() => searchGlobal(q, 12), []))),
    questionUrl
      ? safeFetch(() => fetchQuestionAnswers(questionUrl, 15), [])
      : Promise.resolve([] as RawQuestionAnswerItem[]),
  ]);

  const rawZhihu = zhihuBatches.flat();
  const rawGlobal = globalBatches.flat();

  const pool = curateRawItems(
    rawZhihu,
    rawGlobal,
    questionAnswers,
    followeeSet,
    quotaNotice
  );

  emit({
    type: "evidence_ready",
    zhihuCount: pool.zhihuIds.length,
    globalCount: pool.globalIds.length,
    questionAnswersCount: questionAnswers.length,
  });

  // Stage 3: Signal Funnel Audit & Claim Stress-Test
  emit({
    type: "stage",
    stage: 3,
    message: "同行评审官正在逐条对账、打捞沧海遗珠并生成反转规则…",
    detail: `已过滤 ${pool.funnel.filteredNoise} 条重复/低密度噪音，精审 ${pool.funnel.retainedEvidence} 条有效证据`,
  });

  const audit = await runStage3Audit(normalizedInput, plan, pool);

  // Merge LLM hidden gem annotations back into authentic evidence map (selective: max 3)
  if (Array.isArray(audit.hiddenGems) && audit.hiddenGems.length > 0) {
    const validGems = audit.hiddenGems
      .filter((g) => pool.evidences[g.id]?.source === "zhihu")
      .slice(0, 3);
    if (validGems.length > 0) {
      for (const ev of Object.values(pool.evidences)) {
        ev.isHiddenGem = false;
      }
      for (const gem of validGems) {
        const target = pool.evidences[gem.id];
        target.isHiddenGem = true;
        if (gem.reason) target.hiddenGemReason = String(gem.reason).trim();
      }
    }
  }

  const validAxisOptionMap = new Map<string, Set<string>>();
  for (const axis of plan.flipAxes) {
    validAxisOptionMap.set(
      axis.id,
      new Set(axis.options.map((o) => o.id))
    );
  }

  const finalClaims: ClaimAudit[] = plan.claims.map((planned) => {
    const matched = audit.claims?.find((c) => c.id === planned.id);
    const validEvidenceIds = (matched?.evidenceIds || [])
      .filter((id) => Boolean(pool.evidences[id]))
      .slice(0, 5);

    const overrides = (matched?.conditionOverrides || [])
      .filter((ov) => validAxisOptionMap.get(ov.axisId)?.has(ov.whenOptionId))
      .map((ov) => ({
        axisId: ov.axisId,
        whenOptionId: ov.whenOptionId,
        newVerdict: sanitizeVerdict(ov.newVerdict),
        overrideNote: String(ov.overrideNote || "").trim(),
        triggerEvidenceId:
          ov.triggerEvidenceId && pool.evidences[ov.triggerEvidenceId]
            ? ov.triggerEvidenceId
            : validEvidenceIds[0],
      }));

    return {
      id: planned.id,
      claimText: planned.claimText,
      sourceSpan: planned.sourceSpan,
      globalStance:
        matched?.globalStance?.trim() || "全网公开资料以常规参数与理想场景介绍为主。",
      zhihuReality:
        matched?.zhihuReality?.trim() || "知乎检索到的实测细节有限，建议结合原文进一步核实。",
      verdict: sanitizeVerdict(matched?.verdict),
      confidence:
        matched?.confidence === "high" || matched?.confidence === "low"
          ? matched.confidence
          : "medium",
      keyNuance:
        matched?.keyNuance?.trim() || "请展开关联知乎原文确认适用边界条件。",
      evidenceIds:
        validEvidenceIds.length > 0
          ? validEvidenceIds
          : [...pool.zhihuIds.slice(0, 2), ...pool.globalIds.slice(0, 1)],
      conditionOverrides: overrides,
    };
  });

  const hiddenGemsFinal = Object.values(pool.evidences).filter(
    (e) => e.isHiddenGem
  ).length;

  const report: VerifyReport = {
    id: `rep_${cacheKey}_${Date.now().toString(36)}`,
    mode: "live",
    cached: false,
    inputRaw: normalizedInput,
    topicTitle: plan.topicTitle,
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
    executiveVerdict:
      audit.executiveVerdict?.trim() ||
      "已完成全网口径与知乎一线实测对账，请切换下方个人处境滑块查看结论反转点。",
    funnel: {
      ...pool.funnel,
      hiddenGemsFound: hiddenGemsFinal,
    },
    flipAxes: plan.flipAxes,
    claims: finalClaims,
    evidences: pool.evidences,
    quotaNotice: pool.quotaNotice,
  };

  reportCache.set(cacheKey, report, 30 * 60 * 1000);
  emit({ type: "report", report });
  return report;
}
