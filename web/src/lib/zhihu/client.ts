import { searchCache, hotCache } from "@/lib/cache";
import type { HotListItem, QuotaItem } from "@/lib/types";

const BASE_URL = "https://developer.zhihu.com";

export interface RawZhihuSearchItem {
  Title: string;
  ContentType?: string;
  ContentID?: string;
  ContentText: string;
  Url: string;
  CommentCount?: number;
  VoteUpCount?: number;
  AuthorName?: string;
  AuthorAvatar?: string;
  AuthorBadge?: string;
  AuthorBadgeText?: string;
  EditTime?: number;
  CommentInfoList?: Array<{ Content?: string }>;
  AuthorityLevel?: string;
  RankingScore?: number;
}

export interface RawQuestionAnswerItem {
  ContentType?: string;
  ContentToken?: string;
  Url: string;
  Summary: string;
}

export class ZhihuApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: number,
    public readonly isRateLimit = false
  ) {
    super(message);
    this.name = "ZhihuApiError";
  }
}

export function getAccessSecret(): string {
  return (process.env.ZHIHU_ACCESS_SECRET || "").trim();
}

export function isLiveModeConfigured(): boolean {
  const mode = (process.env.ZHIHU_API_MODE || "live").trim().toLowerCase();
  return mode !== "mock" && getAccessSecret().length > 0;
}

function buildAuthHeaders(extraHeaders?: Record<string, string>): Record<string, string> {
  const secret = getAccessSecret();
  if (!secret) {
    throw new ZhihuApiError("服务端尚未配置 ZHIHU_ACCESS_SECRET", 500, 20001);
  }
  return {
    Authorization: `Bearer ${secret}`,
    "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
    "Content-Type": "application/json",
    ...extraHeaders,
  };
}

export function stripHtmlTags(text: string): string {
  return String(text || "")
    .replace(/<\/?em>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatUnixDate(unixSeconds?: number): string | undefined {
  if (!unixSeconds || !Number.isFinite(Number(unixSeconds))) return undefined;
  const ms = Number(unixSeconds) > 1e12 ? Number(unixSeconds) : Number(unixSeconds) * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

async function requestZhihuGet<T>(
  endpoint: string,
  params: Record<string, string | number | undefined> = {},
  extraHeaders?: Record<string, string>,
  timeoutMs = 12000
): Promise<T> {
  const url = new URL(`${BASE_URL}${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url.toString(), {
      method: "GET",
      headers: buildAuthHeaders(extraHeaders),
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await resp.text();
    let payload: { Code?: number; Message?: string; Data?: T } | null = null;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new ZhihuApiError(
        `知乎开放平台返回非 JSON 响应 (HTTP ${resp.status})`,
        resp.status
      );
    }

    if (resp.status !== 200 || payload?.Code !== 0) {
      const code = payload?.Code;
      const isRateLimit = code === 30001 || resp.status === 429;
      throw new ZhihuApiError(
        isRateLimit
          ? "知乎开放平台触发频率限制或当日额度不足 (Code 30001)"
          : payload?.Message || `知乎接口请求失败 (HTTP ${resp.status}, Code ${code})`,
        resp.status,
        code,
        isRateLimit
      );
    }

    return payload.Data as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function searchZhihu(
  query: string,
  count = 8,
  timeoutMs = 3800
): Promise<RawZhihuSearchItem[]> {
  const normalized = query.trim();
  if (!normalized) return [];
  const cacheKey = `zhihu:${normalized}:${count}`;
  const cached = searchCache.get(cacheKey) as RawZhihuSearchItem[] | undefined;
  if (cached) return cached;

  const data = await requestZhihuGet<{ Items?: RawZhihuSearchItem[] }>(
    "/api/v1/content/zhihu_search",
    { Query: normalized, Count: Math.min(Math.max(count, 1), 10) },
    undefined,
    timeoutMs
  );
  const items = Array.isArray(data?.Items) ? data.Items : [];
  searchCache.set(cacheKey, items, 15 * 60 * 1000);
  return items;
}

export async function searchGlobal(
  query: string,
  count = 12,
  timeoutMs = 3800
): Promise<RawZhihuSearchItem[]> {
  const normalized = query.trim();
  if (!normalized) return [];
  const cacheKey = `global:${normalized}:${count}`;
  const cached = searchCache.get(cacheKey) as RawZhihuSearchItem[] | undefined;
  if (cached) return cached;

  const data = await requestZhihuGet<{ Items?: RawZhihuSearchItem[] }>(
    "/api/v1/content/global_search",
    {
      Query: normalized,
      Count: Math.min(Math.max(count, 1), 20),
      SearchDB: "all",
    },
    undefined,
    timeoutMs
  );
  const items = Array.isArray(data?.Items) ? data.Items : [];
  searchCache.set(cacheKey, items, 15 * 60 * 1000);
  return items;
}

export async function fetchQuestionAnswers(
  questionUrl: string,
  limit = 15,
  timeoutMs = 3800
): Promise<RawQuestionAnswerItem[]> {
  const normalized = questionUrl.trim();
  if (!normalized) return [];
  const cacheKey = `qanswers:${normalized}:${limit}`;
  const cached = searchCache.get(cacheKey) as RawQuestionAnswerItem[] | undefined;
  if (cached) return cached;

  const data = await requestZhihuGet<{ Items?: RawQuestionAnswerItem[] }>(
    "/api/v1/content/question_answers",
    { QuestionUrl: normalized, Offset: 0, Limit: Math.min(Math.max(limit, 1), 30) },
    undefined,
    timeoutMs
  );
  const items = Array.isArray(data?.Items) ? data.Items : [];
  searchCache.set(cacheKey, items, 15 * 60 * 1000);
  return items;
}

export async function fetchHotList(limit = 15): Promise<HotListItem[]> {
  const cacheKey = `hot:${limit}`;
  const cached = hotCache.get(cacheKey) as HotListItem[] | undefined;
  if (cached) return cached;

  const data = await requestZhihuGet<{
    Items?: Array<{
      Title: string;
      Url: string;
      ThumbnailUrl?: string;
      Summary?: string;
    }>;
  }>("/api/v1/content/hot_list", { Limit: Math.min(Math.max(limit, 1), 30) });

  const items: HotListItem[] = (data?.Items || []).map((it) => ({
    title: it.Title,
    url: it.Url,
    thumbnailUrl: it.ThumbnailUrl || undefined,
    summary: it.Summary || undefined,
  }));
  hotCache.set(cacheKey, items, 30 * 60 * 1000);
  return items;
}

export async function fetchQuota(): Promise<QuotaItem[]> {
  const data = await requestZhihuGet<
    Array<{
      APIID: string;
      APIName: string;
      TotalQuota: number;
      TotalUsed: number;
      RemainingQuota: number;
    }>
  >("/api/v1/quota");

  return (Array.isArray(data) ? data : []).map((q) => ({
    apiId: q.APIID,
    apiName: q.APIName,
    totalQuota: Number(q.TotalQuota ?? 0),
    totalUsed: Number(q.TotalUsed ?? 0),
    remainingQuota: Number(q.RemainingQuota ?? 0),
  }));
}

export async function fetchAuthorizedFollowees(
  oauthAccessToken: string,
  timeoutMs = 2000
): Promise<string[]> {
  if (!oauthAccessToken) return [];
  try {
    const data = await requestZhihuGet<{
      Items?: Array<{ Name?: string; name?: string }>;
    }>(
      "/api/v1/user/followees",
      { Limit: 50 },
      { "X-OAuth-Token": oauthAccessToken },
      timeoutMs
    );
    return (data?.Items || [])
      .map((item) => item.Name || item.name || "")
      .filter(Boolean);
  } catch {
    return [];
  }
}
