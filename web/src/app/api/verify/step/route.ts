import { cookies } from "next/headers";
import {
  buildEvidenceGroundedFallbackReport,
  computeVerifyCacheKey,
  executeStage1Plan,
  executeStage2Search,
  executeStage3Claims,
  executeStage4Flips,
  getCachedVerifyReport,
  type CuratedEvidencePool,
  type Stage1Plan,
  type VerifyScope,
} from "@/lib/llm/pipeline";
import { getSession, SESSION_COOKIE_NAME } from "@/lib/zhihu/oauth";
import { ZhihuApiError } from "@/lib/zhihu/client";
import type { VerifyReport } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StepRequestBody {
  step?: "plan" | "search" | "audit_claims" | "audit_flips" | "audit_fallback";
  input?: string;
  scope?: VerifyScope;
  contextTitle?: string;
  bypassCache?: boolean;
  compact?: boolean;
  startedAt?: number;
  plan?: Stage1Plan;
  pool?: CuratedEvidencePool;
  report?: VerifyReport;
  fallbackNote?: string;
}

/**
 * 100% Stateless 4-step progressive JSON API (CloudBase 5s-safe, full 737e79b product quality):
 * - step="plan":         cache hit check + LLM claim decomposition (1-3 claims) & 2 Zhihu queries (~2.7s)
 * - step="search":       QPS-paced dual Zhihu + Global search -> full 10 Zhihu + 4 Global pool (~1.6s)
 * - step="audit_claims": full multi-claim audit + verdict + low-vote hiddenGems (~3.3s) -> UI opens immediately!
 * - step="audit_flips":  dedicated 2-3 condition flipAxes + overrides extraction + 60m cache write (~3.1s)
 * - step="audit_fallback": explicit evidence-only fallback only if upstream Zhida is unavailable
 */
export async function POST(request: Request) {
  let body: StepRequestBody = {};
  try {
    body = (await request.json()) as StepRequestBody;
  } catch {
    return Response.json({ error: "请求体须为合法 JSON" }, { status: 400 });
  }

  const step = body.step;
  if (
    step !== "plan" &&
    step !== "search" &&
    step !== "audit_claims" &&
    step !== "audit_flips" &&
    step !== "audit_fallback"
  ) {
    return Response.json({ error: "不支持的核验阶段参数" }, { status: 400 });
  }

  const scope: VerifyScope = body.scope === "quote" ? "quote" : "full";
  const contextTitle =
    typeof body.contextTitle === "string"
      ? body.contextTitle.trim().slice(0, 160)
      : undefined;

  const cookieStore = await cookies();
  const session = getSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const followeeNames = session?.user.followeeNames || [];

  try {
    if (step === "audit_flips") {
      if (!body.report || !Array.isArray(body.report.claims)) {
        return Response.json(
          { error: "缺少基础核验结果，无法提炼前提反转条件" },
          { status: 400 }
        );
      }
      const completeReport = await executeStage4Flips(body.report, {
        scope,
        contextTitle,
        compact: Boolean(body.compact),
        throwOnLlmError: true,
      });
      return Response.json(
        { report: completeReport },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const input = String(body.input || "").trim();
    if (input.length < 2) {
      return Response.json(
        { error: "请输入待核验的决策问题、产品卖点或知乎问题链接（至少 2 个字）" },
        { status: 400 }
      );
    }
    if (input.length > 2000) {
      return Response.json(
        { error: "单次输入请控制在 2000 字以内" },
        { status: 400 }
      );
    }

    if (step === "plan") {
      const cacheKey = computeVerifyCacheKey(input, scope, contextTitle);
      if (!body.bypassCache) {
        const cached = getCachedVerifyReport(cacheKey, followeeNames);
        if (cached) {
          return Response.json(
            { cached: true, report: cached },
            { headers: { "Cache-Control": "no-store" } }
          );
        }
      }
      const plan = await executeStage1Plan(input, scope, contextTitle, {
        throwOnError: true,
      });
      return Response.json(
        { cached: false, plan },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (step === "search") {
      if (!body.plan || !Array.isArray(body.plan.claims)) {
        return Response.json({ error: "缺少第一阶段规划结果" }, { status: 400 });
      }
      const { pool, questionAnswersCount } = await executeStage2Search(
        input,
        body.plan,
        followeeNames,
        3400
      );
      return Response.json(
        { pool, questionAnswersCount },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!body.plan || !body.pool) {
      return Response.json(
        { error: "缺少检索结果，无法整理结论" },
        { status: 400 }
      );
    }

    if (step === "audit_fallback") {
      const report = buildEvidenceGroundedFallbackReport(
        input,
        scope,
        body.plan,
        body.pool,
        {
          contextTitle,
          startedAt:
            typeof body.startedAt === "number" && Number.isFinite(body.startedAt)
              ? body.startedAt
              : Date.now(),
          note:
            typeof body.fallbackNote === "string" && body.fallbackNote.trim()
              ? body.fallbackNote.trim()
              : undefined,
        }
      );
      return Response.json(
        { report },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // step === "audit_claims"
    const report = await executeStage3Claims(
      input,
      scope,
      body.plan,
      body.pool,
      {
        contextTitle,
        startedAt:
          typeof body.startedAt === "number" && Number.isFinite(body.startedAt)
            ? body.startedAt
            : Date.now(),
        compact: Boolean(body.compact),
        throwOnLlmError: true,
      }
    );
    return Response.json(
      { report },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const status =
      err instanceof ZhihuApiError && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    const message =
      err instanceof ZhihuApiError
        ? err.message
        : err instanceof Error
        ? err.message
        : "核验管线发生未知错误";
    return Response.json(
      {
        error: message,
        code:
          err instanceof ZhihuApiError && err.code
            ? String(err.code)
            : undefined,
      },
      { status, headers: { "Cache-Control": "no-store" } }
    );
  }
}
