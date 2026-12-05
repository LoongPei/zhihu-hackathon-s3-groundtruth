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

export type VerifyScope = "full" | "quote";

export interface Stage1Plan {
  topicTitle: string;
  claims: Array<{ id: string; claimText: string; sourceSpan?: string }>;
  zhihuQueries: string[];
  globalQueries: string[];
}

export interface CuratedEvidencePool {
  evidences: Record<string, EvidenceItem>;
  zhihuIds: string[];
  globalIds: string[];
  funnel: SignalFunnel;
  quotaNotice?: string;
}

interface Stage3ClaimsOutput {
  verdictHeadline?: string;
  overallVerdict?: VerdictType;
  executiveVerdict?: string;
  claims?: Array<{
    id: string;
    globalStance?: string;
    zhihuReality?: string;
    verdict?: VerdictType;
    confidence?: "high" | "medium" | "low";
    keyNuance?: string;
    evidenceIds?: string[];
  }>;
}

interface Stage4FlipsOutput {
  flipAxes?: FlipAxis[];
  overrides?: Array<{
    claimId?: string;
    axisId?: string;
    whenOptionId?: string;
    newVerdict?: VerdictType;
    overrideNote?: string;
    triggerEvidenceId?: string;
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
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (VALID_VERDICTS.has(trimmed as VerdictType)) {
      return trimmed as VerdictType;
    }
    if (/(?:谣言|不属实|不成立|假消息|翻车|打脸|与实测不符)/.test(trimmed)) {
      return "debunked";
    }
    if (/(?:过时|旧版本|已失效)/.test(trimmed)) {
      return "outdated";
    }
    if (/(?:样本不足|证据不足|难以判断|未知)/.test(trimmed)) {
      return "insufficient";
    }
    if (/(?:部分成立|看条件|有前提|看情况|需看前提)/.test(trimmed)) {
      return "conditional";
    }
    if (/(?:基本成立|实测成立|属实|成立)/.test(trimmed)) {
      return "supported";
    }
  }
  return "conditional";
}

function inferDistinctOverrideVerdict(
  baseVerdict: VerdictType,
  rawNewVerdict: unknown,
  overrideNote: string
): VerdictType {
  const parsed = sanitizeVerdict(rawNewVerdict);
  if (parsed !== baseVerdict) return parsed;

  const negRe =
    /(?:不行|不成立|不属实|腰斩|打折|吃紧|不可用|负担|添乱|风险|不推荐|翻车|不划算|更累|受限|缩水|变慢|短板|难|差|无法|卡|不够|人工|手动|堵塞|推扩|油污|失效|降频|烫|噪音)/;
  const posRe =
    /(?:成立|省心|够用|流畅|划算|推荐|可控|缓解|足够|没问题|适合|值得|大幅减少|可用|放心|优势|自动|丝滑|轻载|无压力)/;

  if (baseVerdict === "conditional") {
    if (negRe.test(overrideNote)) return "debunked";
    if (posRe.test(overrideNote)) return "supported";
    return "debunked";
  }
  if (baseVerdict === "supported") {
    return negRe.test(overrideNote) ? "debunked" : "conditional";
  }
  if (baseVerdict === "debunked") {
    return posRe.test(overrideNote) ? "supported" : "conditional";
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

/** Normalize punctuation & whitespace so repeated queries hit the same stable cache */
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

function stripUrlsAndMeta(raw: string): string {
  return raw
    .replace(/参考问题[：:]\s*https?:\/\/\S+/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanQueryCore(text: string, maxLen = 16): string {
  const cleaned = text
    .replace(/^(?:请问|想问下|如何看待|怎么评价|怎么看待|听说|网传|真的吗|是不是|到底)/, "")
    .replace(/[？?！!。，,；;：“”"‘’'（）()【】《》「」]/g, " ")
    .replace(/(?:真的吗|是不是真的|靠谱吗|值得买吗|有必要吗|吗|呢)$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || text.trim()).slice(0, maxLen).trim();
}

export function buildFallbackPlan(
  inputRaw: string,
  scope: VerifyScope,
  contextTitle?: string
): Stage1Plan {
  const cleanText = stripUrlsAndMeta(inputRaw) || inputRaw.trim();
  const topicTitle =
    cleanText.length <= 22 ? cleanText : cleanText.slice(0, 20).trim() + "…";
  const core = cleanQueryCore(cleanText, 16);
  const ctxCore = contextTitle ? cleanQueryCore(contextTitle, 10) : "";

  if (scope === "quote") {
    const qBase = ctxCore ? `${core.slice(0, 12)} ${ctxCore}`.trim() : core;
    return {
      topicTitle: topicTitle || "划词实测核对",
      claims: [
        {
          id: "c1",
          claimText: cleanText.slice(0, 110),
          sourceSpan: cleanText.slice(0, 80),
        },
      ],
      zhihuQueries: [
        `${qBase} 实测`.slice(0, 20),
        `${core.slice(0, 14)} 真实 体验`.slice(0, 20),
      ],
      globalQueries: [`${qBase} 数据`.slice(0, 20)],
    };
  }

  const sentences = cleanText
    .split(/[。！？；，\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);

  const claims: Stage1Plan["claims"] =
    sentences.length >= 2 && cleanText.length > 35
      ? sentences.slice(0, 3).map((s, idx) => ({
          id: `c${idx + 1}`,
          claimText: s.slice(0, 80),
          sourceSpan: inputRaw.includes(s.slice(0, 28))
            ? s.slice(0, 28)
            : undefined,
        }))
      : [
          {
            id: "c1",
            claimText: cleanText.slice(0, 96),
            sourceSpan:
              cleanText.length >= 6 && inputRaw.includes(cleanText.slice(0, 28))
                ? cleanText.slice(0, 28)
                : undefined,
          },
        ];

  return {
    topicTitle: topicTitle || "实测核对",
    claims,
    zhihuQueries: [
      `${core} 实测 真实`.slice(0, 20).trim(),
      `${core.slice(0, 14)} 踩坑 反例`.slice(0, 20).trim(),
    ],
    globalQueries: [`${core} 数据 评测`.slice(0, 20).trim()],
  };
}

export function computeVerifyCacheKey(
  inputRaw: string,
  scope: VerifyScope,
  contextTitle?: string
): string {
  const cacheSeed = [
    scope,
    normalizeTextForCache(contextTitle || ""),
    normalizeTextForCache(inputRaw.trim()),
  ].join("|");
  return crypto
    .createHash("sha256")
    .update(cacheSeed)
    .digest("hex")
    .slice(0, 20);
}

export function getCachedVerifyReport(
  cacheKey: string,
  followeeNames: string[] = []
): VerifyReport | null {
  const cached = reportCache.get(cacheKey) as VerifyReport | undefined;
  if (!cached) return null;
  const followeeSet = new Set(followeeNames);
  return {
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
}

/**
 * Step 1: LLM-driven Claim Decomposition & Dual-Query Planning (~2.5s - 3.4s)
 * Uses strict user-message JSON framing so zhida-fast-1p5 never drifts into free-form Q&A Markdown.
 */
export async function executeStage1Plan(
  inputRaw: string,
  scope: VerifyScope,
  contextTitle?: string,
  options: { throwOnError?: boolean } = {}
): Promise<Stage1Plan> {
  if (!isLiveModeConfigured()) {
    throw new ZhihuApiError(
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于演示模式，暂无法实时检索。",
      503,
      20001
    );
  }

  const cleanInput = inputRaw.trim();
  const fallback = buildFallbackPlan(cleanInput, scope, contextTitle);

  const systemPrompt =
    "你是「真尺 · GroundTruth」的核对规划器。不要直接回答用户的问题，只做结构化断言拆解并输出单个严格合法的 JSON 对象。";

  const userPrompt =
    scope === "quote"
      ? `请将下面知乎回答中被划选的单句拆解为 JSON 格式的核查计划（注意：不要回答该句，不要发散到原问题其他话题，只输出一个严格合法的 JSON 对象）：

【所在问题背景（仅用于消歧义）】
${contextTitle || "无"}

【用户划选的原句（只核验这一句）】
"""
${cleanInput.slice(0, 360)}
"""

拆解要求：
1. 若这句话只含 1 个核心事实则拆 1 条 claim；若含前后对比两层事实则拆 2 条，严禁硬凑第 3 条；
2. 【极性铁律】claim 必须写成「原句本身的正向断言」，严禁把“官方已辟谣”“实测不属实”写成 claim；
3. 规划 2 条紧扣该句的知乎搜索词（1条搜实测，1条搜反例/价格）和 1 条站外数据词（均 <=18字）。

请严格返回如下 JSON：
{
  "topicTitle": "8-18字主题",
  "claims": [
    {"id": "c1", "claimText": "正向待核对断言（<=38字）", "sourceSpan": "原句片段"}
  ],
  "zhihuQueries": ["知乎搜索词1", "知乎搜索词2"],
  "globalQueries": ["站外搜索词1"]
}`
      : `请将下面待核查文本拆解为 JSON 格式的核查计划（注意：不要回答该文本的问题，只输出一个严格合法的 JSON 对象，不要 Markdown 解释）：

【待核查文本】
"""
${cleanInput.slice(0, 700)}
"""

拆解要求：
1. 若文本涉及产品选购、技术选型、生活/通勤/体验决策或多点宣传文案，拆出 2-3 条不同维度的正向待核对断言（每条 <=36字）；
2. 若文本是单一传闻或单一客观事件，拆 1-2 条核心断言即可；
3. 【极性铁律（严禁违背）】每条 claim 都必须是「待检验的原传闻/原宣传本身的正向断言」！严禁把“官方已辟谣”“原意为业务调整而非裁员”“50%其实是海军陆军比喻”“网传很火”这类澄清或辟谣结果写成 claim！
4. 规划 2 条知乎搜索词（第1条搜一线实测/真实体验，第2条搜反例/踩坑/辟谣细节）和 1 条站外权威数据词（均 <=18字）。

请严格返回如下 JSON：
{
  "topicTitle": "8-18字主题（仅陈述主题，不写结论）",
  "claims": [
    {"id": "c1", "claimText": "待核对断言1（<=36字）", "sourceSpan": "原文片段或空串"},
    {"id": "c2", "claimText": "待核对断言2（<=36字）", "sourceSpan": "原文片段或空串"}
  ],
  "zhihuQueries": ["知乎实测搜索词", "知乎踩坑反例搜索词"],
  "globalQueries": ["站外数据或官方回应搜索词"]
}`;

  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      12000
    );
    const parsed = extractJsonObject<Partial<Stage1Plan>>(res.content);
    const maxClaims = scope === "quote" ? 2 : 3;

    // Filter out any accidentally leaked "debunk explanation" claim on pure rumors
    const rawClaims = Array.isArray(parsed.claims) ? parsed.claims : [];
    const filteredClaims = rawClaims
      .slice(0, maxClaims)
      .map((c, idx) => {
        const text = String(c?.claimText || "").trim();
        const rawSpan =
          typeof c?.sourceSpan === "string" ? c.sourceSpan.trim() : "";
        const verifiedSpan =
          rawSpan.length >= 4 && cleanInput.includes(rawSpan)
            ? rawSpan
            : undefined;
        return {
          id: c?.id || `c${idx + 1}`,
          claimText: text,
          sourceSpan: verifiedSpan,
        };
      })
      .filter(
        (c) =>
          c.claimText.length >= 4 &&
          !/(?:官方已辟谣|并不属实|并非裁|原意为.*而非|系误读|已否认)/.test(
            c.claimText
          )
      );

    const claims =
      filteredClaims.length > 0
        ? filteredClaims.map((c, idx) => ({ ...c, id: `c${idx + 1}` }))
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
            .slice(0, 1)
        : fallback.globalQueries;

    return {
      topicTitle: String(parsed.topicTitle || fallback.topicTitle).trim(),
      claims,
      zhihuQueries,
      globalQueries,
    };
  } catch (err) {
    if (options.throwOnError) {
      throw err;
    }
    return fallback;
  }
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
      /\d+(?:\.\d+)?\s*(?:%|倍|万|元|港币|HKD|k|K|ms|秒|天|小时|kg|GB|G|公里|km|平米|平|㎡|尺|QPS|tokens?|℃|度|折|成)/i.test(
        text
      );

    const isHiddenGemCandidate =
      actualSource === "zhihu" &&
      (votes ?? 999) <= 80 &&
      text.length >= 360 &&
      (authority === "4" || hasConcreteNumbers || comments.length > 0);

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
        ? `仅 ${votes ?? 0} 赞但含 ${text.length} 字实测细节${hasConcreteNumbers ? "与具体数据" : ""}，容易被高赞排序埋在后面`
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

/**
 * Step 2: Dual-Query Zhihu + Global Search (~1.5s - 2.1s)
 * Spaces zhihuQueries[1] at >=1050ms after zhihuQueries[0] so Zhihu's 1 QPS/s limit is NEVER tripped,
 * yielding up to 16 raw Zhihu + 10 raw Global items -> full 10 Zhihu + 4 Global curated evidence pool!
 */
export async function executeStage2Search(
  inputRaw: string,
  plan: Stage1Plan,
  followeeNames: string[] = [],
  upstreamTimeoutMs = 3400
): Promise<{ pool: CuratedEvidencePool; questionAnswersCount: number }> {
  if (!isLiveModeConfigured()) {
    throw new ZhihuApiError(
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于演示模式，暂无法实时检索。",
      503,
      20001
    );
  }

  const t0 = Date.now();
  const normalizedInput = inputRaw.trim();
  const followeeSet = new Set(followeeNames);
  const questionUrl = extractZhihuQuestionUrl(normalizedInput);
  let quotaNotice: string | undefined;

  const safeFetch = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ZhihuApiError && err.isRateLimit) {
        quotaNotice = "部分检索接口触发频率限制，已使用当前可用来源。";
      }
      return fallback;
    }
  };

  const zQ1 = plan.zhihuQueries[0] || plan.topicTitle;
  const zQ2 =
    plan.zhihuQueries[1] && plan.zhihuQueries[1] !== zQ1
      ? plan.zhihuQueries[1]
      : undefined;
  const gQ1 = plan.globalQueries[0] || zQ1;

  const [zhihuBatch1, globalItems, questionAnswers] = await Promise.all([
    zQ1
      ? safeFetch(() => searchZhihu(zQ1, 8, upstreamTimeoutMs), [])
      : Promise.resolve([] as RawZhihuSearchItem[]),
    gQ1
      ? safeFetch(() => searchGlobal(gQ1, 10, upstreamTimeoutMs), [])
      : Promise.resolve([] as RawZhihuSearchItem[]),
    questionUrl
      ? safeFetch(() => fetchQuestionAnswers(questionUrl, 12, upstreamTimeoutMs), [])
      : Promise.resolve([] as RawQuestionAnswerItem[]),
  ]);

  let zhihuBatch2: RawZhihuSearchItem[] = [];
  if (zQ2) {
    const elapsed = Date.now() - t0;
    if (elapsed < 1050) {
      await new Promise((r) => setTimeout(r, 1050 - elapsed));
    }
    zhihuBatch2 = await safeFetch(() => searchZhihu(zQ2, 8, 2200), []);
  }

  const pool = curateRawItems(
    [...zhihuBatch1, ...zhihuBatch2],
    globalItems,
    questionAnswers,
    followeeSet,
    quotaNotice
  );

  return { pool, questionAnswersCount: questionAnswers.length };
}

export function buildEvidenceGroundedFallbackReport(
  inputRaw: string,
  scope: VerifyScope,
  plan: Stage1Plan,
  pool: CuratedEvidencePool,
  options: { contextTitle?: string; startedAt?: number; note?: string } = {}
): VerifyReport {
  const startedAt = options.startedAt || Date.now();
  const normalizedInput = inputRaw.trim();
  const cacheKey = computeVerifyCacheKey(
    normalizedInput,
    scope,
    options.contextTitle
  );
  const defaultZhihuIds = pool.zhihuIds.slice(0, 3);
  const defaultGlobalIds = pool.globalIds.slice(0, 2);

  const finalClaims: ClaimAudit[] = plan.claims.map((planned, idx) => {
    const zEv =
      pool.evidences[pool.zhihuIds[idx % Math.max(pool.zhihuIds.length, 1)]];
    const gEv =
      pool.evidences[pool.globalIds[idx % Math.max(pool.globalIds.length, 1)]];
    const evIds = [zEv?.id, gEv?.id, ...defaultZhihuIds, ...defaultGlobalIds]
      .filter((x): x is string => Boolean(x))
      .filter((x, i, arr) => arr.indexOf(x) === i)
      .slice(0, 3);

    return {
      id: planned.id,
      claimText: planned.claimText,
      sourceSpan: planned.sourceSpan,
      globalStance: gEv
        ? `站外资料《${gEv.title}》提到：${gEv.excerpt.slice(0, 90)}`
        : "公开资料以常规情况介绍为主。",
      zhihuReality: zEv
        ? `知乎答主 @${zEv.authorName} 实测：${zEv.excerpt.slice(0, 120)}`
        : "暂未检索到足够的知乎一线实测样本。",
      verdict: zEv ? "conditional" : "insufficient",
      confidence: zEv ? "medium" : "low",
      keyNuance: zEv
        ? "可点下方出处直接查看知乎答主原文与前提条件。"
        : "社区实测样本不足，建议谨慎验证。",
      evidenceIds: evIds,
      conditionOverrides: [],
    };
  });

  const headline =
    pool.zhihuIds.length > 0
      ? `已汇总 ${pool.zhihuIds.length} 条知乎实测，建议结合具体前提判断`
      : plan.topicTitle;

  return {
    id: `rep_${cacheKey}_${Date.now().toString(36)}`,
    mode: "live",
    cached: false,
    inputRaw: normalizedInput,
    topicTitle: plan.topicTitle,
    verdictHeadline: headline,
    overallVerdict: pool.zhihuIds.length > 0 ? "conditional" : "insufficient",
    generatedAt: new Date().toISOString(),
    latencyMs: Math.max(1, Date.now() - startedAt),
    executiveVerdict:
      pool.zhihuIds.length > 0
        ? `已检索到 ${pool.funnel.retainedEvidence} 条相关来源，下方已挂载知乎一线回答和站外资料，可点原文核对。`
        : "当前检索到的有效实测样本较少，建议换更具体的关键词重试。",
    funnel: pool.funnel,
    flipAxes: [],
    claims: finalClaims,
    evidences: pool.evidences,
    quotaNotice:
      options.note ||
      pool.quotaNotice ||
      "知乎直答整理接口当前繁忙或超时，已先为您展示实时检索到的知乎原回答与出处，点「重新整理」可补全 AI 结论与前提反转。",
  };
}

/**
 * Step 3: Multi-Claim Evidence-Grounded Audit (tuned ~2.1s - 2.7s for CloudBase 3s SCF budget)
 * Evaluates ALL 1-3 claims against top Zhihu + Global sources with strict polarity guard.
 */
export async function executeStage3Claims(
  inputRaw: string,
  scope: VerifyScope,
  plan: Stage1Plan,
  pool: CuratedEvidencePool,
  options: {
    contextTitle?: string;
    startedAt?: number;
    compact?: boolean;
    throwOnLlmError?: boolean;
  } = {}
): Promise<VerifyReport> {
  if (!isLiveModeConfigured()) {
    throw new ZhihuApiError(
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于演示模式，暂无法实时检索。",
      503,
      20001
    );
  }

  const startedAt = options.startedAt || Date.now();
  const normalizedInput = inputRaw.trim();
  const cacheKey = computeVerifyCacheKey(
    normalizedInput,
    scope,
    options.contextTitle
  );

  const compact = Boolean(options.compact);
  const selectedIds = [
    ...pool.zhihuIds.slice(0, compact ? 4 : 5),
    ...pool.globalIds.slice(0, compact ? 1 : 2),
  ];
  const evList = selectedIds
    .map((id) => pool.evidences[id])
    .filter((e): e is EvidenceItem => Boolean(e))
    .map((e) => ({
      id: e.id,
      s: e.source,
      t: e.title.slice(0, compact ? 30 : 36),
      x: e.excerpt.slice(0, compact ? 95 : 125),
      ...(e.commentCounterpoint && !compact
        ? { cm: e.commentCounterpoint.slice(0, 45) }
        : {}),
    }));

  if (evList.length === 0) {
    return buildEvidenceGroundedFallbackReport(inputRaw, scope, plan, pool, {
      contextTitle: options.contextTitle,
      startedAt,
    });
  }

  const systemPrompt =
    "你是真尺实测核对员。只据资料输出单个严格合法JSON对象，精炼准确，禁Markdown。";

  const userPrompt = `${
    options.contextTitle ? `背景:${options.contextTitle.slice(0, 64)}\n` : ""
  }原话:${normalizedInput.slice(0, 260)}
断言:${JSON.stringify(
    plan.claims.map((c) => ({ id: c.id, claimText: c.claimText.slice(0, 40) }))
  )}
资料(Z=知乎主证,G=站外):${JSON.stringify(evList)}
规则:1.overallVerdict与verdict严取英文枚举"supported"|"conditional"|"debunked"|"outdated"|"insufficient";2.极性铁律:判断原说法真假,谣言/已辟谣必判"debunked"且verdictHeadline直指属谣言/不属实;3.只引给定ID优先Z。
输出JSON:{"verdictHeadline":"10-18字结论","overallVerdict":"枚举","executiveVerdict":"<=42字总结","claims":[{"id":"c1","globalStance":"<=20字","zhihuReality":"<=${
    compact ? "32" : "38"
  }字","verdict":"枚举","keyNuance":"<=16字","evidenceIds":["Z1","Z2","G1"]}]}`;

  let audit: Stage3ClaimsOutput;
  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      10000
    );
    audit = extractJsonObject<Stage3ClaimsOutput>(res.content);
  } catch (err) {
    if (options.throwOnLlmError) {
      throw err;
    }
    return buildEvidenceGroundedFallbackReport(inputRaw, scope, plan, pool, {
      contextTitle: options.contextTitle,
      startedAt,
    });
  }

  const finalClaims: ClaimAudit[] = plan.claims.map((planned, idx) => {
    const matched =
      audit.claims?.find((c) => c.id === planned.id) ||
      (idx === 0 ? audit.claims?.[0] : undefined);
    const validEvidenceIds = (matched?.evidenceIds || [])
      .filter((id) => Boolean(pool.evidences[id]))
      .sort((a, b) => {
        const aIsZhihu = pool.evidences[a]?.source === "zhihu" ? 0 : 1;
        const bIsZhihu = pool.evidences[b]?.source === "zhihu" ? 0 : 1;
        return aIsZhihu - bIsZhihu;
      })
      .slice(0, 5);

    const baseVerdict = sanitizeVerdict(matched?.verdict);
    const finalEvIds =
      validEvidenceIds.length > 0
        ? validEvidenceIds
        : [...pool.zhihuIds.slice(0, 2), ...pool.globalIds.slice(0, 1)];
    const zhihuRefCount = finalEvIds.filter(
      (id) => pool.evidences[id]?.source === "zhihu"
    ).length;

    return {
      id: planned.id,
      claimText: planned.claimText,
      sourceSpan: planned.sourceSpan,
      globalStance:
        matched?.globalStance?.trim() || "公开资料以常规情况介绍为主。",
      zhihuReality:
        matched?.zhihuReality?.trim() ||
        "检索到的知乎实测细节有限，可点原文进一步了解。",
      verdict: baseVerdict,
      confidence:
        matched?.confidence === "high" || matched?.confidence === "low"
          ? matched.confidence
          : zhihuRefCount >= 2
          ? "high"
          : zhihuRefCount === 1
          ? "medium"
          : "low",
      keyNuance:
        matched?.keyNuance?.trim() || "可点出处查看知乎答主原文与前提条件。",
      evidenceIds: finalEvIds,
      conditionOverrides: [],
    };
  });

  const executiveVerdict =
    audit.executiveVerdict?.trim() ||
    "已完成全网资料与知乎一线实测核对，点击来源可查看原回答。";

  const rawHeadline = audit.verdictHeadline?.trim();
  const verdictHeadline =
    rawHeadline && rawHeadline.length >= 4 ? rawHeadline : plan.topicTitle;

  let overallVerdict: VerdictType | undefined =
    typeof audit.overallVerdict === "string" && audit.overallVerdict.trim()
      ? sanitizeVerdict(audit.overallVerdict)
      : undefined;

  const debunkPhraseRe =
    /(?:^|[\s，。：「])(?:这是谣言|属谣言|纯属谣言|不属实|完全不属实|并不属实|系谣言|假消息|假的|已辟谣)/;
  if (
    (!overallVerdict || overallVerdict === "supported") &&
    (debunkPhraseRe.test(verdictHeadline) || debunkPhraseRe.test(executiveVerdict))
  ) {
    overallVerdict = "debunked";
  }

  // Check if this is a conclusive single-claim rumor (no personal trade-offs) -> cache immediately
  const isPureSingleRumor =
    overallVerdict === "debunked" &&
    finalClaims.length === 1 &&
    /(?:系谣言|属谣言|纯属谣言|这是谣言|纯属假消息|假消息|已辟谣|完全不属实)/.test(
      verdictHeadline
    );

  const report: VerifyReport = {
    id: `rep_${cacheKey}_${Date.now().toString(36)}`,
    mode: "live",
    cached: false,
    inputRaw: normalizedInput,
    topicTitle: plan.topicTitle,
    verdictHeadline,
    overallVerdict,
    generatedAt: new Date().toISOString(),
    latencyMs: Math.max(1, Date.now() - startedAt),
    executiveVerdict,
    funnel: pool.funnel,
    flipAxes: [],
    claims: finalClaims,
    evidences: pool.evidences,
    quotaNotice: pool.quotaNotice,
  };

  if (isPureSingleRumor) {
    reportCache.set(cacheKey, report, 60 * 60 * 1000);
  }
  return report;
}

/**
 * Step 4: Dedicated Evidence-Driven Condition Flip Extractor (tuned ~2.0s - 2.5s for CloudBase 3s SCF budget)
 * Extracts 2-3 genuine user-condition flipAxes + claim overrides for decision/buying/tech/lifestyle topics,
 * and cleanly returns [] for pure rumors / breaking news.
 */
export async function executeStage4Flips(
  report: VerifyReport,
  options: {
    scope?: VerifyScope;
    contextTitle?: string;
    compact?: boolean;
    throwOnLlmError?: boolean;
  } = {}
): Promise<VerifyReport> {
  if (!isLiveModeConfigured()) {
    throw new ZhihuApiError(
      "服务端未配置 ZHIHU_ACCESS_SECRET 或处于演示模式。",
      503,
      20001
    );
  }

  const scope: VerifyScope = options.scope === "quote" ? "quote" : "full";
  const compact = Boolean(options.compact);
  const cacheKey = computeVerifyCacheKey(
    report.inputRaw,
    scope,
    options.contextTitle
  );

  const zhihuEvs = Object.values(report.evidences)
    .filter((e) => e.source === "zhihu")
    .slice(0, compact ? 3 : 4);
  const globalEvs = compact
    ? []
    : Object.values(report.evidences)
        .filter((e) => e.source === "global")
        .slice(0, 1);

  const evList = [...zhihuEvs, ...globalEvs].map((e) => ({
    id: e.id,
    t: e.title.slice(0, 30),
    x: e.excerpt.slice(0, compact ? 90 : 115),
    ...(e.commentCounterpoint && !compact
      ? { cm: e.commentCounterpoint.slice(0, 45) }
      : {}),
  }));

  if (evList.length === 0 || report.claims.length === 0) {
    reportCache.set(cacheKey, report, 60 * 60 * 1000);
    return report;
  }

  const claimsSummary = report.claims.map((c) => ({
    id: c.id,
    t: c.claimText.slice(0, 28),
    v: c.verdict,
  }));

  const systemPrompt =
    "只输出单行纯JSON，严禁写文章或Markdown。纯谣言/突发新闻返回{\"flipAxes\":[],\"overrides\":[]}；选购/技术/通勤/决策题务必提炼2-3个不同前提轴。";

  const userPrompt = `提取前提反转轴与翻转规则JSON。
原话:${report.inputRaw.slice(0, 200)}
结论:${JSON.stringify(claimsSummary)}
资料:${JSON.stringify(evList)}
规则:1.纯谣言或单一客观新闻返回{"flipAxes":[],"overrides":[]};2.决策对比题提炼${
    scope === "quote" ? "1-2" : compact ? "2" : "2-3"
  }个不同用户前提轴(每轴2选项,不含description);3.每轴非默认项x在overrides至少绑1条claimId且newVerdict严取supported|conditional|debunked并与原v不同。
格式:{"flipAxes":[{"id":"a1","label":"4字维度","defaultOptionId":"d","options":[{"id":"d","label":"<=6字基准"},{"id":"x","label":"<=6字反转"}]},{"id":"a2","label":"4字维度","defaultOptionId":"d","options":[{"id":"d","label":"<=6字基准"},{"id":"x","label":"<=6字反转"}]}],"overrides":[{"claimId":"c1","axisId":"a1","whenOptionId":"x","newVerdict":"debunked","overrideNote":"<=16字","triggerEvidenceId":"Z1"},{"claimId":"c1","axisId":"a2","whenOptionId":"x","newVerdict":"supported","overrideNote":"<=16字","triggerEvidenceId":"Z2"}]}`;

  let parsed: Stage4FlipsOutput;
  try {
    const res = await callLlm(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      10000
    );
    parsed = extractJsonObject<Stage4FlipsOutput>(res.content);
  } catch (err) {
    if (options.throwOnLlmError) {
      throw err;
    }
    return report;
  }

  const rawAxes: FlipAxis[] = Array.isArray(parsed.flipAxes)
    ? parsed.flipAxes
        .slice(0, 3)
        .filter(
          (a) =>
            a &&
            typeof a.id === "string" &&
            typeof a.label === "string" &&
            Array.isArray(a.options) &&
            a.options.length >= 2
        )
        .map((axis, idx) => {
          const opts = axis.options.slice(0, 3).map((o, oi) => {
            const label = String(o.label || `选项 ${oi + 1}`).trim();
            return {
              id: String(o.id || `opt_${oi + 1}`).trim(),
              label,
              description: String(o.description || label).trim(),
            };
          });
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

  const rawOverrides = Array.isArray(parsed.overrides) ? parsed.overrides : [];
  const usedAxisIds = new Set<string>();
  const defaultClaimId = report.claims[0]?.id || "c1";

  const overridesByClaim = new Map<
    string,
    Array<{
      axisId: string;
      whenOptionId: string;
      newVerdict: VerdictType;
      overrideNote: string;
      triggerEvidenceId?: string;
    }>
  >();

  for (const ov of rawOverrides) {
    const axisId = String(ov?.axisId || "").trim();
    const axis = axisLookup.get(axisId);
    if (!axis) continue;

    const whenOptionId = String(ov?.whenOptionId || "").trim();
    const optExists = axis.options.some((o) => o.id === whenOptionId);
    if (!optExists || whenOptionId === axis.defaultOptionId) continue;

    const note = String(ov?.overrideNote || "").trim();
    if (!note) continue;

    const targetClaim =
      report.claims.find((c) => c.id === String(ov?.claimId || "").trim()) ||
      report.claims[0];
    if (!targetClaim) continue;

    const newVerdict = inferDistinctOverrideVerdict(
      targetClaim.verdict,
      ov?.newVerdict,
      note
    );
    if (newVerdict === targetClaim.verdict) continue;

    const triggerEvidenceId =
      ov?.triggerEvidenceId && report.evidences[ov.triggerEvidenceId]
        ? ov.triggerEvidenceId
        : targetClaim.evidenceIds[0];

    const list = overridesByClaim.get(targetClaim.id) || [];
    // Prevent duplicate override for same (claim, axis, option)
    if (
      !list.some(
        (existing) =>
          existing.axisId === axisId && existing.whenOptionId === whenOptionId
      )
    ) {
      list.push({
        axisId,
        whenOptionId,
        newVerdict,
        overrideNote: note,
        triggerEvidenceId,
      });
      overridesByClaim.set(targetClaim.id, list);
      usedAxisIds.add(axisId);
    }
  }

  // Ensure every valid axis returned by LLM is bound if LLM omitted override on a 2nd/3rd axis
  for (const axis of rawAxes) {
    if (usedAxisIds.has(axis.id)) continue;
    const altOpt = axis.options.find((o) => o.id !== axis.defaultOptionId);
    const targetClaim = report.claims.find((c) => c.id === defaultClaimId);
    if (altOpt && targetClaim && altOpt.description && altOpt.description !== altOpt.label) {
      const inferred = inferDistinctOverrideVerdict(
        targetClaim.verdict,
        undefined,
        altOpt.description
      );
      if (inferred !== targetClaim.verdict) {
        const list = overridesByClaim.get(targetClaim.id) || [];
        list.push({
          axisId: axis.id,
          whenOptionId: altOpt.id,
          newVerdict: inferred,
          overrideNote: `切换至「${altOpt.label}」：${altOpt.description}`,
          triggerEvidenceId: targetClaim.evidenceIds[0],
        });
        overridesByClaim.set(targetClaim.id, list);
        usedAxisIds.add(axis.id);
      }
    }
  }

  // Hydrate helpful hover tooltip descriptions from bound overrideNote when LLM omitted verbose description
  const effectiveFlipAxes = rawAxes
    .filter((ax) => usedAxisIds.has(ax.id))
    .map((ax) => ({
      ...ax,
      options: ax.options.map((opt) => {
        if (opt.description && opt.description !== opt.label) return opt;
        if (opt.id === ax.defaultOptionId) {
          return { ...opt, description: `基准前提：${opt.label}` };
        }
        for (const list of overridesByClaim.values()) {
          const hit = list.find(
            (ov) => ov.axisId === ax.id && ov.whenOptionId === opt.id
          );
          if (hit?.overrideNote) {
            return { ...opt, description: hit.overrideNote };
          }
        }
        return opt;
      }),
    }));
  const updatedClaims: ClaimAudit[] = report.claims.map((c) => ({
    ...c,
    conditionOverrides: overridesByClaim.get(c.id) || [],
  }));

  const completeReport: VerifyReport = {
    ...report,
    flipAxes: effectiveFlipAxes,
    claims: updatedClaims,
  };

  reportCache.set(cacheKey, completeReport, 60 * 60 * 1000);
  return completeReport;
}

/**
 * Unified SSE pipeline (used by /api/verify): chains Steps 1 -> 2 -> 3 -> 4
 */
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
  const followeeNames = options.followeeNames || [];

  const cacheKey = computeVerifyCacheKey(
    normalizedInput,
    scope,
    options.contextTitle
  );

  if (!options.bypassCache) {
    const cached = getCachedVerifyReport(cacheKey, followeeNames);
    if (cached) {
      emit({ type: "report", report: cached });
      return cached;
    }
  }

  emit({ type: "stage", stage: 1, message: "正在拆解待核对的说法…" });
  const plan = await executeStage1Plan(
    normalizedInput,
    scope,
    options.contextTitle
  );
  emit({
    type: "plan",
    topicTitle: plan.topicTitle,
    claimsPreview: plan.claims,
    flipAxes: [],
    queries: { zhihu: plan.zhihuQueries, global: plan.globalQueries },
  });

  emit({ type: "stage", stage: 2, message: "正在检索全网资料与知乎实测…" });
  const { pool, questionAnswersCount } = await executeStage2Search(
    normalizedInput,
    plan,
    followeeNames
  );
  emit({
    type: "evidence_ready",
    zhihuCount: pool.zhihuIds.length,
    globalCount: pool.globalIds.length,
    questionAnswersCount,
  });

  emit({ type: "stage", stage: 3, message: "正在对照知乎实测整理结论…" });
  const baseReport = await executeStage3Claims(
    normalizedInput,
    scope,
    plan,
    pool,
    { contextTitle: options.contextTitle, startedAt }
  );

  const completeReport = await executeStage4Flips(baseReport, {
    scope,
    contextTitle: options.contextTitle,
  });
  completeReport.latencyMs = Math.max(1, Date.now() - startedAt);
  reportCache.set(cacheKey, completeReport, 60 * 60 * 1000);

  emit({ type: "report", report: completeReport });
  return completeReport;
}
