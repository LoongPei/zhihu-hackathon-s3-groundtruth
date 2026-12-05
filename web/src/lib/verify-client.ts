import type { VerifyReport } from "@/lib/types";

export interface ProgressiveVerifyOptions {
  input: string;
  scope?: "full" | "quote";
  contextTitle?: string;
  bypassCache?: boolean;
  signal?: AbortSignal;
  onProgress?: (hint: string) => void;
  /** Fired immediately after Step 3 so the Result UI opens without waiting for Step 4 flips */
  onBaseReport?: (report: VerifyReport, pendingFlips: boolean) => void;
  /** Fired after Step 4 completes with 0-3 evidence-driven flipAxes merged in */
  onFlipsReady?: (completeReport: VerifyReport) => void;
  /** Fired if Step 4 fails even after retry so the UI can show an honest 1-click retry */
  onFlipsError?: (message: string) => void;
}

class StepHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "StepHttpError";
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

async function postVerifyStep<T>(
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const resp = await fetch("/api/verify/step", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
    cache: "no-store",
  });

  const rawText = await resp.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    json = null;
  }

  if (!resp.ok) {
    const serverMsg =
      typeof json?.error === "string" && json.error.trim()
        ? json.error.trim()
        : `实时核验请求失败（HTTP ${resp.status}），请稍后重试`;
    throw new StepHttpError(serverMsg, resp.status);
  }

  if (!json) {
    throw new StepHttpError("服务返回格式异常，请稍后重试", 502);
  }

  return json as T;
}

async function callWithTransientRetry<T>(
  fn: (attempt: number) => Promise<T>,
  signal?: AbortSignal,
  onRetryHint?: (status: number, attempt: number) => void,
  maxRetries = 2
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if ((err as Error)?.name === "AbortError") throw err;
      lastErr = err;
      const status = err instanceof StepHttpError ? err.status : 500;
      const retryable = status === 429 || status === 433 || status >= 500;
      if (!retryable || attempt >= maxRetries) throw err;
      // Avoid burning multiple 429 retries in a row; 433 is a local SCF 3s timeout and safe to retry twice quickly
      if (status === 429 && attempt >= 1) throw err;
      onRetryHint?.(status, attempt + 1);
      await sleep(status === 429 ? 3200 : 280, signal);
    }
  }
  throw lastErr;
}

function buildClientFallbackPlan(inputRaw: string, scope: "full" | "quote") {
  const clean = inputRaw
    .replace(/参考问题[：:]\s*https?:\/\/\S+/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const core = clean
    .replace(/[？?！!。，,；;：“”"‘’'（）()【】《》「」]/g, " ")
    .trim()
    .slice(0, 16);
  const sentences = clean
    .split(/[。！？；，\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  const claims =
    scope === "full" && sentences.length >= 2 && clean.length > 35
      ? sentences.slice(0, 3).map((s, i) => ({ id: `c${i + 1}`, claimText: s.slice(0, 80) }))
      : [{ id: "c1", claimText: clean.slice(0, 96) }];
  return {
    topicTitle: clean.length <= 22 ? clean : clean.slice(0, 20) + "…",
    claims,
    zhihuQueries: [`${core} 实测 真实`.slice(0, 20), `${core.slice(0, 14)} 踩坑 反例`.slice(0, 20)],
    globalQueries: [`${core} 数据 评测`.slice(0, 20)],
  };
}

/**
 * Dedicated Step 4 retry helper so the user can re-extract 2-3 flipAxes with 1 click if Step 4 throttled.
 */
export async function fetchReportFlips(
  baseReport: VerifyReport,
  options: {
    scope?: "full" | "quote";
    contextTitle?: string;
    signal?: AbortSignal;
  } = {}
): Promise<VerifyReport> {
  const res = await callWithTransientRetry(
    (attempt) =>
      postVerifyStep<{ report?: VerifyReport }>(
        {
          step: "audit_flips",
          scope: options.scope === "quote" ? "quote" : "full",
          contextTitle: options.contextTitle,
          compact: attempt > 0,
          report: baseReport,
        },
        options.signal
      ),
    options.signal,
    undefined,
    2
  );
  if (!res.report) {
    throw new Error("未能提炼前提反转条件，请重试");
  }
  return res.report;
}

/**
 * 100% Stateless 4-step progressive verification orchestrator:
 * - Step 1 (`plan`):         LLM decomposes 1-3 atomic claims + 2 Zhihu search queries (~2.8s)
 * - Step 2 (`search`):       QPS-paced dual Zhihu + Global search -> full 10+4 pool (~1.6s)
 * - Step 3 (`audit_claims`): Full multi-claim audit + verdict + hiddenGems (~3.3s) -> fires `onBaseReport` immediately!
 * - Step 4 (`audit_flips`):  Dedicated 2-3 condition flipAxes extraction (~3.1s) -> fires `onFlipsReady` smoothly!
 */
export async function runProgressiveVerify(
  options: ProgressiveVerifyOptions
): Promise<VerifyReport> {
  const startedAt = Date.now();
  const scope = options.scope === "quote" ? "quote" : "full";
  const base = {
    input: options.input,
    scope,
    contextTitle: options.contextTitle,
  };

  // Step 1: Cache lookup + LLM claim & query decomposition
  options.onProgress?.("正在拆解核心说法与反例检索词…");
  let plan: {
    topicTitle: string;
    claims: Array<{ id: string; claimText: string; sourceSpan?: string }>;
    zhihuQueries: string[];
    globalQueries: string[];
  };

  try {
    const step1 = await callWithTransientRetry(
      () =>
        postVerifyStep<{
          cached?: boolean;
          report?: VerifyReport;
          plan?: typeof plan;
        }>(
          {
            ...base,
            step: "plan",
            bypassCache: Boolean(options.bypassCache),
          },
          options.signal
        ),
      options.signal,
      (status) => {
        if (status === 429) {
          options.onProgress?.("知乎直答接口稍忙，正在等待重试拆解…");
        }
      }
    );

    if (step1.cached && step1.report) {
      options.onBaseReport?.(step1.report, false);
      return step1.report;
    }
    plan = step1.plan || buildClientFallbackPlan(options.input, scope);
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    plan = buildClientFallbackPlan(options.input, scope);
  }

  // Step 2: Dual Zhihu + Global retrieval (~1.6s)
  const claimCount = plan.claims?.length || 1;
  options.onProgress?.(
    `已拆解 ${claimCount} 条核心说法，正在检索知乎实测与踩坑反例…`
  );
  const step2 = await callWithTransientRetry(
    () =>
      postVerifyStep<{
        pool?: {
          evidences: Record<string, unknown>;
          zhihuIds: string[];
          globalIds: string[];
          funnel: unknown;
          quotaNotice?: string;
        };
      }>(
        {
          ...base,
          step: "search",
          plan,
        },
        options.signal
      ),
    options.signal
  );

  if (!step2.pool) {
    throw new Error("未能检索到有效来源，请稍后重试");
  }

  const zhihuCount = step2.pool.zhihuIds?.length || 0;
  const globalCount = step2.pool.globalIds?.length || 0;
  options.onProgress?.(
    zhihuCount > 0
      ? `已找到 ${zhihuCount} 条知乎回答与 ${globalCount} 条站外参考，正在对照整理结论…`
      : "正在整理双源核验结论…"
  );

  // Step 3: Full multi-claim audit (~3.3s)
  let baseReport: VerifyReport;
  let isFallback = false;
  try {
    const step3 = await callWithTransientRetry(
      (attempt) =>
        postVerifyStep<{ report?: VerifyReport }>(
          {
            ...base,
            step: "audit_claims",
            compact: attempt > 0,
            startedAt,
            plan,
            pool: step2.pool,
          },
          options.signal
        ),
      options.signal,
      (status) => {
        options.onProgress?.(
          status === 429
            ? "知乎直答接口稍忙，正在等待重试整理结论…"
            : "信息较丰富，正在加速整理结论…"
        );
      },
      2
    );
    if (!step3.report) {
      throw new Error("未能生成核验结论");
    }
    baseReport = step3.report;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    isFallback = true;
    const status = err instanceof StepHttpError ? err.status : 500;
    const reasonNote =
      status === 429
        ? "知乎直答接口触发每分钟频率限制，已先展示实时检索到的知乎原回答与出处，稍等数秒点「重新整理」即可补全 AI 结论与前提反转。"
        : "云端整理请求暂时超时，已先展示实时检索到的知乎原回答与出处，点「重新整理」可重新生成 AI 结论与前提反转。";

    const fb = await postVerifyStep<{ report?: VerifyReport }>(
      {
        ...base,
        step: "audit_fallback",
        startedAt,
        plan,
        pool: step2.pool,
        fallbackNote: reasonNote,
      },
      options.signal
    );
    if (!fb.report) throw err;
    baseReport = fb.report;
  }

  // Open the full Result View immediately!
  const isPureSingleRumor =
    baseReport.overallVerdict === "debunked" &&
    baseReport.claims.length === 1 &&
    /(?:系谣言|属谣言|纯属谣言|这是谣言|纯属假消息|假消息|已辟谣|完全不属实)/.test(
      baseReport.verdictHeadline || ""
    );
  const shouldFetchFlips =
    !isFallback &&
    !isPureSingleRumor &&
    Object.keys(baseReport.evidences || {}).length > 0;
  options.onBaseReport?.(baseReport, shouldFetchFlips);

  if (!shouldFetchFlips) {
    return baseReport;
  }

  // Step 4: Dedicated progressive flipAxes extraction (2-3 axes for decision topics, 0 for pure rumors)
  try {
    await sleep(600, options.signal);
    const completeReport = await fetchReportFlips(baseReport, {
      scope,
      contextTitle: options.contextTitle,
      signal: options.signal,
    });
    options.onFlipsReady?.(completeReport);
    return completeReport;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    const status = err instanceof StepHttpError ? err.status : 500;
    options.onFlipsError?.(
      status === 429
        ? "知乎直答每分钟限流，稍等几秒可点击补全前提反转维度"
        : "提炼前提反转维度超时，可点击重试"
    );
    return baseReport;
  }
}
