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

type VerifyScope = "full" | "quote";

interface Stage1Plan {
  topicTitle: string;
  claims: Array<{ id: string; claimText: string; sourceSpan?: string }>;
  zhihuQueries: string[];
  globalQueries: string[];
}

interface Stage3AuditOutput {
  /** Direct one-sentence verdict displayed as the big headline */
  verdictHeadline?: string;
  /** Explicit overall truth verdict on the user's original question/claim */
  overallVerdict?: VerdictType;
  executiveVerdict: string;
  /** Evidence-driven condition axes: only extracted from real retrieved evidence when genuine trade-offs exist */
  flipAxes?: FlipAxis[];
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

/** Normalize punctuation & whitespace so selecting the same sentence with/without trailing period hits the same stable cache */
function normalizeTextForCache(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s，。！？、；：“”‘’"'.,!?;:()（）【】《》「」\-—]+/g, "")
    .trim();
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

function buildFallbackPlan(
  inputRaw: string,
  scope: VerifyScope,
  contextTitle?: string
): Stage1Plan {
  const cleanQuote = inputRaw.replace(/\s+/g, " ").trim();
  const shortTopic = cleanQuote.slice(0, 32);
  const queryBase = contextTitle
    ? `${shortTopic.slice(0, 14)} ${contextTitle.slice(0, 10)}`
    : shortTopic.slice(0, 22);

  if (scope === "quote") {
    return {
      topicTitle: shortTopic || "划词实测核对",
      claims: [
        {
          id: "c1",
          claimText: cleanQuote.slice(0, 120),
          sourceSpan: cleanQuote.slice(0, 80),
        },
      ],
      zhihuQueries: [`${queryBase} 实测 真实`, `${shortTopic.slice(0, 18)} 体验 对比`],
      globalQueries: [`${queryBase} 数据 实测`],
    };
  }

  return {
    topicTitle: shortTopic || "实测核对",
    claims: [
      { id: "c1", claimText: `关于「${shortTopic}」的核心说法在实测中是否成立` },
      { id: "c2", claimText: `长期使用或实际落地时的隐性成本与坑点` },
      { id: "c3", claimText: `对比同类替代方案时的适用边界` },
    ],
    zhihuQueries: [`${shortTopic.slice(0, 18)} 实测 踩坑`, `${shortTopic.slice(0, 18)} 真实体验 对比`],
    globalQueries: [`${shortTopic.slice(0, 18)} 参数 评测`],
  };
}

async function runStage1Plan(
  inputRaw: string,
  scope: VerifyScope,
  contextTitle?: string
): Promise<Stage1Plan> {
  const systemPrompt =
    scope === "quote"
      ? `你是「真尺 · GroundTruth」的单句划词检索规划器。
用户在一篇知乎回答里划选了一句话想验真假。
铁律：
1. 只核验用户划选的那一句话本身，绝不能发散去评价原问题里的其他话题！
2. 如果这句话只包含一个核心事实，就只输出 1 条 claim；如果包含前后对比的两层事实（如“深圳能租两居，香港只能租单间”），最多拆成 2 条原子 claim。绝对不要硬凑第 3 条！
3. 【极性铁律】claim 必须写成「被检验的那句原话本身的正向断言」，绝不能把“网上传闻很火”或“官方已辟谣不属实”写成 claim！
4. 不要猜测用户条件维度（条件维度留到查完真实知乎实测后再由证据决定）。
只输出一个合法 JSON 对象，不要包含 Markdown 代码块。`
      : `你是「真尺 · GroundTruth」的核对规划器。
把用户输入的传闻、疑问、宣传文案或产品卖点，拆成 1-3 条忠于原意的具体待核对断言，并规划知乎和站外交叉验证搜索词。
【极性铁律（严禁违背）】：
- 无论你事先是否知道某个传闻是谣言，拆出来的每条 claim 都必须是「待检验的原传闻 / 原宣传本身的正向断言」！
- 举例：用户问「腾讯真的要裁员50%吗？」，正确拆法是 c1:「腾讯计划大规模裁员50%」、c2:「网传“50%”指裁员比例而非内部业务调整」；
- 严禁把「网传腾讯裁员50%在社交媒体传播」「腾讯公关回应裁员不属实」「50%其实是海军陆军比喻」这类“元事实”或“辟谣结果”写成待核对 claim（否则后续会把辟谣判成“实测成立”，导致页面把谣言显示成绿灯成立！）。
- 如果用户只是问一个单一事实/传闻，拆 1-2 条核心断言即可，不要硬凑无意义的废话条目。
- 不要提前猜测用户条件维度。
用词平实克制，只输出一个合法 JSON 对象，不要包含 Markdown 代码块。`;

  const userPrompt =
    scope === "quote"
      ? `【所在问题背景（仅用于消歧义，禁止将其扩写成额外 claim）】
${contextTitle || "无"}

【用户划选的原句（只核验这一句）】
"""
${inputRaw.slice(0, 400)}
"""

请严格返回如下 JSON：
{
  "topicTitle": "用 8-18 字概括这句话在核对什么",
  "claims": [
    {"id": "c1", "claimText": "严格忠于划选句的正向待核对断言（1-2 条即可，不要跑题，不要写辟谣结果）", "sourceSpan": "划选句中对应的原文片段"}
  ],
  "zhihuQueries": ["紧扣这句话核心事实的知乎搜索词1（<=20字）", "紧扣这句话实测/价格/反例的知乎搜索词2（<=20字）"],
  "globalQueries": ["紧扣这句话官方公告/客观数据的站外交叉验证搜索词（<=20字）"]
}`
      : `【用户输入】
"""
${inputRaw.slice(0, 1200)}
"""

请严格返回如下 JSON：
{
  "topicTitle": "8-20 字概括用户想核对的问题/传闻（仅陈述主题，不写结论）",
  "claims": [
    {"id": "c1", "claimText": "1-3 条具体、正向陈述原传闻/原宣传的待核对断言（严禁写“官方已辟谣”或“网上流传很广”）", "sourceSpan": "若输入为文案，填原文连续片段（6-32字），否则空串"}
  ],
  "zhihuQueries": ["知乎搜索词1（挖掘实测/一线经历/澄清分析，<=22字）", "知乎搜索词2（挖掘反例/踩坑/辟谣细节，<=22字）"],
  "globalQueries": ["站外交叉验证搜索词（官方回应/参数/权威报道，<=22字）"]
}`;

  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      20000
    );
    const parsed = extractJsonObject<Partial<Stage1Plan>>(res.content);
    const fallback = buildFallbackPlan(inputRaw, scope, contextTitle);

    const maxClaims = scope === "quote" ? 2 : 3;
    const minClaims = 1;

    const claims =
      Array.isArray(parsed.claims) && parsed.claims.length >= minClaims
        ? parsed.claims.slice(0, maxClaims).map((c, idx) => {
            const rawSpan =
              typeof c.sourceSpan === "string" ? c.sourceSpan.trim() : "";
            const verifiedSpan =
              rawSpan.length >= 4 && inputRaw.includes(rawSpan)
                ? rawSpan
                : undefined;
            return {
              id: c.id || `c${idx + 1}`,
              claimText: String(c.claimText || "").trim(),
              sourceSpan: verifiedSpan,
            };
          })
        : fallback.claims;

    const zhihuQueries =
      Array.isArray(parsed.zhihuQueries) && parsed.zhihuQueries.length > 0
        ? parsed.zhihuQueries
            .map((q) => String(q).trim())
            .filter(Boolean)
            .slice(0, 2)
        : fallback.zhihuQueries;

    const globalQueries =
      Array.isArray(parsed.globalQueries) && parsed.globalQueries.length > 0
        ? parsed.globalQueries
            .map((q) => String(q).trim())
            .filter(Boolean)
            .slice(0, 2)
        : fallback.globalQueries;

    return {
      topicTitle: String(parsed.topicTitle || fallback.topicTitle).trim(),
      claims,
      zhihuQueries,
      globalQueries,
    };
  } catch {
    return buildFallbackPlan(inputRaw, scope, contextTitle);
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

  const ingestSearchItem = (
    item: RawZhihuSearchItem,
    preferSource: "zhihu" | "global"
  ) => {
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

    const votes =
      typeof item.VoteUpCount === "number" ? item.VoteUpCount : undefined;
    const authority = item.AuthorityLevel
      ? String(item.AuthorityLevel)
      : undefined;
    const hasConcreteNumbers =
      /\d+(?:\.\d+)?\s*(?:%|倍|万|元|港币|HKD|k|K|ms|秒|天|小时|kg|GB|G|公里|km|平米|平|㎡|尺|QPS|tokens?)/i.test(
        text
      );

    const isHiddenGemCandidate =
      actualSource === "zhihu" &&
      (votes ?? 999) <= 50 &&
      text.length >= 480 &&
      (authority === "4" || hasConcreteNumbers);

    const rawAuthor = stripHtmlTags(item.AuthorName || "");
    const authorName =
      rawAuthor && rawAuthor.length <= 24
        ? rawAuthor
        : rawAuthor
        ? rawAuthor.slice(0, 18) + "…"
        : actualSource === "zhihu"
        ? "知乎答主"
        : "站外来源";

    const ev: EvidenceItem = {
      id: "",
      source: actualSource,
      title: stripHtmlTags(item.Title || "无标题"),
      url: item.Url,
      contentType:
        item.ContentType || (actualSource === "zhihu" ? "Answer" : "Web"),
      authorName,
      authorBadgeText: item.AuthorBadgeText || undefined,
      voteUpCount: votes,
      commentCount:
        typeof item.CommentCount === "number" ? item.CommentCount : undefined,
      authorityLevel: authority,
      editDate,
      excerpt: text.slice(0, 420) + (text.length > 420 ? "…" : ""),
      verbatimVerified: true,
      rawCharCount: text.length,
      commentCounterpoint: comments[0]?.slice(0, 180),
      isHiddenGem: false,
      hiddenGemReason: isHiddenGemCandidate
        ? `只有 ${votes ?? 0} 赞，但正文有 ${text.length} 字且带具体数据，容易被高赞排序埋在后面`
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
  // Keep external web sources strictly as secondary cross-validation (max 4, preferring higher authority)
  globalCandidates.sort(
    (a, b) => Number(b.authorityLevel || 0) - Number(a.authorityLevel || 0)
  );
  const selectedGlobal = globalCandidates.slice(0, 4);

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

  const totalScanned =
    rawZhihu.length + rawGlobal.length + rawQuestionAnswers.length;
  const retainedEvidence = zhihuIds.length + globalIds.length;
  const filteredNoise = Math.max(0, totalScanned - retainedEvidence);
  const hiddenGemsFound = selectedZhihu.filter((e) => e.isHiddenGem).length;

  const filterReasons: Array<{ label: string; count: number }> = [];
  if (filteredDuplicate > 0)
    filterReasons.push({ label: "重复内容", count: filteredDuplicate });
  if (filteredAd > 0)
    filterReasons.push({ label: "疑似推广", count: filteredAd });
  if (filteredShort > 0)
    filterReasons.push({ label: "内容过短", count: filteredShort });
  if (filteredStale > 0)
    filterReasons.push({ label: "两年以上旧帖", count: filteredStale });
  const tailPruned = Math.max(
    0,
    filteredNoise - filteredDuplicate - filteredAd - filteredShort
  );
  if (tailPruned > 0)
    filterReasons.push({ label: "相关性较弱", count: tailPruned });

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
        ? `已检索到 ${pool.funnel.retainedEvidence} 条相关来源，下方已直接挂载知乎一线回答和站外资料，可点原文进一步核对。`
        : "当前检索到的有效实测样本较少，建议换更具体的关键词，或去知乎原问题下看更多回答。",
    flipAxes: [],
    claims: plan.claims.map((claim, idx) => {
      const zEv =
        pool.evidences[pool.zhihuIds[idx % Math.max(pool.zhihuIds.length, 1)]];
      const gEv =
        pool.evidences[pool.globalIds[idx % Math.max(pool.globalIds.length, 1)]];
      const evIds = [zEv?.id, gEv?.id, ...defaultZhihuIds, ...defaultGlobalIds]
        .filter((x): x is string => Boolean(x))
        .filter((x, i, arr) => arr.indexOf(x) === i)
        .slice(0, 3);

      return {
        id: claim.id,
        globalStance: gEv
          ? `站外资料《${gEv.title}》提到：${gEv.excerpt.slice(0, 100)}`
          : "公开资料以常规情况介绍为主。",
        zhihuReality: zEv
          ? `知乎答主 @${zEv.authorName} 实测：${zEv.excerpt.slice(0, 130)}`
          : "暂未检索到足够的知乎一线实测样本。",
        verdict: zEv ? "conditional" : "insufficient",
        confidence: zEv ? "medium" : "low",
        keyNuance: zEv
          ? "可点下方出处直接查看知乎答主原文与前提条件。"
          : "社区实测样本不足，建议谨慎验证。",
        evidenceIds: evIds,
        conditionOverrides: [],
      };
    }),
  };
}

async function runStage3Audit(
  inputRaw: string,
  scope: VerifyScope,
  plan: Stage1Plan,
  pool: CuratedEvidencePool,
  contextTitle?: string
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

  const systemPrompt = `你是「真尺 · GroundTruth」的实测核对员。
定位原则：**以知乎一线实测（Z开头）为核心依据，以站外官方口径/权威报道（G开头）作为交叉验证**。
只依据下面提供的真实资料，逐条核对用户原问题/原传闻/原宣传是否属实。

铁律：
1. 只能引用给定的来源 ID（如 "Z1"、"G1"），优先挂载知乎来源（Z），需要对照官方回应或规格时再补充站外来源（G），严禁编造任何未给出的事实或数字。
2. 证据不够就如实标为 "insufficient"。
3. verdict 与 overallVerdict 只能取："supported"（实测成立）、"conditional"（有前提条件）、"debunked"（与实测/事实不符）、"outdated"（信息过时）、"insufficient"（样本不足）。
4. 【极性铁律与一句话大标题 verdictHeadline】：
   - verdictHeadline 是展示在页面最顶部的一句话直接结论（10-26字），必须直接回答真假，绝不能写成含糊的“XX传闻核实”！
     例：用户问「腾讯真的要裁员50%吗」→ verdictHeadline 应为「腾讯裁员50%属谣言，系业务调配比喻被误读」，overallVerdict 必须为 "debunked"！
   - overallVerdict 和各条 claim.verdict 判断的是「用户问的原传闻/原宣传本身是不是真的」，绝不是判断「官方辟谣是不是真的」；如果原传闻不属实或已辟谣，必须给 "debunked"！
5. 【证据反推条件维度 flipAxes】：
   - 如果是已被明确辟谣的纯谣言或单一客观事实（不存在因用户处境不同而结论翻转的情况），flipAxes 必须返回空数组 []！严禁硬造“传闻版本”“消息来源”这类假切换开关！
   - 只有当知乎实测里「明确指出了导致结论反转的用户自身前提变量」（如地段/预算/流量模式/空间大小/使用频率）时，才提炼 1–2 个 flipAxes（每维 2 个简洁选项）。
   - defaultOptionId 必须代表最常见基准场景，严禁给 defaultOptionId 写 conditionOverrides；conditionOverrides 只能写非默认选项且 newVerdict 必须与 claim.verdict 不同。
6. 语言平实具体，像真人写实测笔记，不要堆砌破折号和套话。
7. 只输出一个合法 JSON 对象，不要加 Markdown 代码块。`;

  const userPrompt = `${
    contextTitle ? `【上下文背景（仅参考，不要偏离待核对说法）】\n${contextTitle}\n\n` : ""
  }【用户原始输入】
${inputRaw.slice(0, 600)}

【待核对的核心断言（共 ${plan.claims.length} 条，严格一一对应）】
${JSON.stringify(plan.claims)}

【本次真实检索到的来源池（Z开头=知乎社区为主，G开头=站外交叉验证）】
${JSON.stringify(allEvList)}

请输出严格 JSON：
{
  "verdictHeadline": "10-26字的一句话明确结论，直接给答案（如「腾讯裁员50%属谣言，系对业务调整比喻的误读」；严禁写「XX传闻核实」）",
  "overallVerdict": "supported | conditional | debunked | outdated | insufficient（针对用户原问题/原传闻本身的最终裁决）",
  "executiveVerdict": "用 1-2 句平实具体的话解释结论依据与关键事实。",
  "flipAxes": [
    {
      "id": "简洁英文id",
      "label": "4-6字中文维度名（必须是用户自身处境变量且来自证据；纯谣言/事实辟谣直接返回 []）",
      "defaultOptionId": "opt_default",
      "options": [
        {"id": "opt_default", "label": "最常见基准情况（<=8字）", "description": "简短说明"},
        {"id": "opt_alt", "label": "会导致结论反转的另一种情况（<=8字）", "description": "简短说明"}
      ]
    }
  ],
  "claims": [
    {
      "id": "必须严格对应上方 claims 的 id",
      "globalStance": "网上传闻/主流宣传是怎么说的（30-70字）",
      "zhihuReality": "知乎答主实测/一线拆解以及官方交叉验证到底怎么说（50-110字）",
      "verdict": "supported | conditional | debunked | outdated | insufficient",
      "confidence": "high | medium | low",
      "keyNuance": "一句话点清真相或关键前提（18-42字）",
      "evidenceIds": ["Z1", "Z2", "G1"],
      "conditionOverrides": [
        {
          "axisId": "必须来自上方 flipAxes[].id",
          "whenOptionId": "必须是该维度的非默认选项（严禁填 defaultOptionId）",
          "newVerdict": "必须与上面 verdict 不同的结论",
          "overrideNote": "切到该条件后为什么结论变了（20-45字，须有上方证据支撑）",
          "triggerEvidenceId": "Z2"
        }
      ]
    }
  ],
  "hiddenGems": [
    {"id": "Z3", "reason": "简短说明这条低赞知乎回答为什么值得看（18-35字）"}
  ]
}
${
  scope === "quote"
    ? "注意：本次为单句划词核验，请紧扣划选句本身判断，flipAxes 最多 1-2 个，若无真实条件反转请直接返回 []。"
    : "注意：flipAxes 最多 2 个，必须真正是影响用户决策的自身条件且有证据支撑；如果是事实辟谣/无条件分歧，请直接返回 []。"
}`;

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
    scope?: VerifyScope;
    contextTitle?: string;
    bypassCache?: boolean;
    followeeNames?: string[];
    onEvent?: (ev: VerifyStreamEvent) => void;
  } = {}
): Promise<VerifyReport> {
  const startedAt = Date.now();
  const scope: VerifyScope = options.scope === "quote" ? "quote" : "full";
  const normalizedInput = inputRaw.trim();
  const emit = options.onEvent || (() => {});
  const followeeSet = new Set(options.followeeNames || []);

  // Punctuation/whitespace-normalized cache key ensures identical quotes always return identical stable results
  const cacheSeed = [
    scope,
    normalizeTextForCache(options.contextTitle || ""),
    normalizeTextForCache(normalizedInput),
  ].join("|");

  const cacheKey = crypto
    .createHash("sha256")
    .update(cacheSeed)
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
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于演示模式，暂无法实时检索。",
      503,
      20001
    );
  }

  // Stage 1: Focused Claim Decomposition (NO blind guessing of flipAxes!)
  emit({
    type: "stage",
    stage: 1,
    message: "正在拆解待核对的说法…",
  });

  const plan = await runStage1Plan(normalizedInput, scope, options.contextTitle);
  emit({
    type: "plan",
    topicTitle: plan.topicTitle,
    claimsPreview: plan.claims,
    flipAxes: [],
    queries: { zhihu: plan.zhihuQueries, global: plan.globalQueries },
  });

  // Stage 2: Concurrent Dual-Source Retrieval
  emit({
    type: "stage",
    stage: 2,
    message: "正在检索全网资料与知乎实测…",
  });

  const questionUrl = extractZhihuQuestionUrl(normalizedInput);
  let quotaNotice: string | undefined;

  const safeFetch = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ZhihuApiError && err.isRateLimit) {
        quotaNotice = "部分接口触发当日额度或频率限制，已使用当前可用来源。";
      }
      return fallback;
    }
  };

  const [zhihuBatches, globalBatches, questionAnswers] = await Promise.all([
    Promise.all(
      plan.zhihuQueries.map((q) => safeFetch(() => searchZhihu(q, 8), []))
    ),
    Promise.all(
      plan.globalQueries.map((q) => safeFetch(() => searchGlobal(q, 12), []))
    ),
    questionUrl
      ? safeFetch(() => fetchQuestionAnswers(questionUrl, 15), [])
      : Promise.resolve([] as RawQuestionAnswerItem[]),
  ]);

  const pool = curateRawItems(
    zhihuBatches.flat(),
    globalBatches.flat(),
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

  // Stage 3: Evidence-Grounded Audit & Evidence-Driven Flip Axes Extraction
  emit({
    type: "stage",
    stage: 3,
    message: "正在对照知乎实测整理结论…",
  });

  const audit = await runStage3Audit(
    normalizedInput,
    scope,
    plan,
    pool,
    options.contextTitle
  );

  // Merge selective hidden gem annotations (max 3)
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

  // Validate evidence-driven flipAxes (0 to 2 axes max)
  const rawAxes: FlipAxis[] = Array.isArray(audit.flipAxes)
    ? audit.flipAxes
        .slice(0, 2)
        .filter(
          (a) =>
            a &&
            typeof a.id === "string" &&
            typeof a.label === "string" &&
            Array.isArray(a.options) &&
            a.options.length >= 2
        )
        .map((axis, idx) => {
          const opts = axis.options.slice(0, 3).map((o, oi) => ({
            id: String(o.id || `opt_${oi + 1}`).trim(),
            label: String(o.label || `选项 ${oi + 1}`).trim(),
            description: String(o.description || "").trim(),
          }));
          const validDefault = opts.some((o) => o.id === axis.defaultOptionId)
            ? String(axis.defaultOptionId)
            : opts[0].id;
          return {
            id: String(axis.id || `axis_${idx + 1}`).trim(),
            label: String(axis.label).trim(),
            defaultOptionId: validDefault,
            options: opts,
          };
        })
    : [];

  const axisLookup = new Map<string, FlipAxis>();
  for (const ax of rawAxes) axisLookup.set(ax.id, ax);

  const usedAxisIds = new Set<string>();

  const finalClaims: ClaimAudit[] = plan.claims.map((planned) => {
    const matched = audit.claims?.find((c) => c.id === planned.id);
    const validEvidenceIds = (matched?.evidenceIds || [])
      .filter((id) => Boolean(pool.evidences[id]))
      .sort((a, b) => {
        const aIsZhihu = pool.evidences[a]?.source === "zhihu" ? 0 : 1;
        const bIsZhihu = pool.evidences[b]?.source === "zhihu" ? 0 : 1;
        return aIsZhihu - bIsZhihu;
      })
      .slice(0, 5);

    const baseVerdict = sanitizeVerdict(matched?.verdict);

    // Hard Guard: NEVER allow defaultOptionId to trigger an override, and require an actual verdict change
    const overrides = (matched?.conditionOverrides || [])
      .map((ov) => ({
        axisId: String(ov.axisId || "").trim(),
        whenOptionId: String(ov.whenOptionId || "").trim(),
        newVerdict: sanitizeVerdict(ov.newVerdict),
        overrideNote: String(ov.overrideNote || "").trim(),
        triggerEvidenceId:
          ov.triggerEvidenceId && pool.evidences[ov.triggerEvidenceId]
            ? ov.triggerEvidenceId
            : validEvidenceIds[0],
      }))
      .filter((ov) => {
        const axis = axisLookup.get(ov.axisId);
        if (!axis) return false;
        const optExists = axis.options.some((o) => o.id === ov.whenOptionId);
        if (!optExists) return false;
        if (ov.whenOptionId === axis.defaultOptionId) return false;
        if (ov.newVerdict === baseVerdict) return false;
        return Boolean(ov.overrideNote);
      });

    overrides.forEach((ov) => usedAxisIds.add(ov.axisId));

    return {
      id: planned.id,
      claimText: planned.claimText,
      sourceSpan: planned.sourceSpan,
      globalStance:
        matched?.globalStance?.trim() || "公开资料以常规情况介绍为主。",
      zhihuReality:
        matched?.zhihuReality?.trim() || "检索到的知乎实测细节有限，可点原文进一步了解。",
      verdict: baseVerdict,
      confidence:
        matched?.confidence === "high" || matched?.confidence === "low"
          ? matched.confidence
          : "medium",
      keyNuance:
        matched?.keyNuance?.trim() || "可点出处查看知乎答主原文与前提条件。",
      evidenceIds:
        validEvidenceIds.length > 0
          ? validEvidenceIds
          : [...pool.zhihuIds.slice(0, 2), ...pool.globalIds.slice(0, 1)],
      conditionOverrides: overrides,
    };
  });

  // Prune any flipAxis that has zero effective verdict flips — never show decorative fake toggles!
  const effectiveFlipAxes = rawAxes.filter((ax) => usedAxisIds.has(ax.id));

  const hiddenGemsFinal = Object.values(pool.evidences).filter(
    (e) => e.isHiddenGem
  ).length;

  const executiveVerdict =
    audit.executiveVerdict?.trim() ||
    "已完成全网资料与知乎一线实测核对，点击来源可查看原回答。";

  const rawHeadline = audit.verdictHeadline?.trim();
  const verdictHeadline =
    rawHeadline && rawHeadline.length >= 4 ? rawHeadline : plan.topicTitle;

  let overallVerdict: VerdictType | undefined =
    audit.overallVerdict && VALID_VERDICTS.has(audit.overallVerdict)
      ? audit.overallVerdict
      : undefined;

  // Polarity Guard: if headline/summary explicitly debunks a rumor as false, never let overallVerdict stay "supported"
  const debunkPhraseRe =
    /(?:^|[\s，。：「])(?:这是谣言|属谣言|纯属谣言|不属实|完全不属实|并不属实|系谣言|假消息|假的|已辟谣)/;
  if (
    (!overallVerdict || overallVerdict === "supported") &&
    (debunkPhraseRe.test(verdictHeadline) || debunkPhraseRe.test(executiveVerdict))
  ) {
    overallVerdict = "debunked";
  }

  const report: VerifyReport = {
    id: `rep_${cacheKey}_${Date.now().toString(36)}`,
    mode: "live",
    cached: false,
    inputRaw: normalizedInput,
    topicTitle: plan.topicTitle,
    verdictHeadline,
    overallVerdict,
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
    executiveVerdict,
    funnel: {
      ...pool.funnel,
      hiddenGemsFound: hiddenGemsFinal,
    },
    flipAxes: effectiveFlipAxes,
    claims: finalClaims,
    evidences: pool.evidences,
    quotaNotice: pool.quotaNotice,
  };

  // Cache for 60 minutes for rock-solid consistency on repeated checks
  reportCache.set(cacheKey, report, 60 * 60 * 1000);
  emit({ type: "report", report });
  return report;
}
