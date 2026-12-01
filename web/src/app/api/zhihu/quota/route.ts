import { fetchQuota, isLiveModeConfigured, ZhihuApiError } from "@/lib/zhihu/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const live = isLiveModeConfigured();
  if (!live) {
    return Response.json({
      live: false,
      llmProvider: "unconfigured",
      quotas: [],
    });
  }

  const llmProvider =
    (process.env.LLM_PROVIDER || "").trim().toLowerCase() === "custom" &&
    process.env.LLM_API_KEY
      ? "custom"
      : "zhihu_zhida";

  try {
    const quotas = await fetchQuota();
    return Response.json({
      live: true,
      llmProvider,
      quotas,
    });
  } catch (err) {
    return Response.json(
      {
        live: true,
        llmProvider,
        quotas: [],
        error: err instanceof ZhihuApiError ? err.message : "额度查询失败",
      },
      { status: 200 }
    );
  }
}
