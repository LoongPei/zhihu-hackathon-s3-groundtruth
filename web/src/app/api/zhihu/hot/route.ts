import { fetchHotList, isLiveModeConfigured, ZhihuApiError } from "@/lib/zhihu/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isLiveModeConfigured()) {
    return Response.json({
      mode: "mock",
      items: [],
      notice: "当前处于未配置密钥或 Mock 模式",
    });
  }

  try {
    const items = await fetchHotList(15);
    return Response.json({
      mode: "live",
      items,
    });
  } catch (err) {
    const message =
      err instanceof ZhihuApiError ? err.message : "热榜加载失败，请稍后重试";
    return Response.json(
      {
        mode: "degraded",
        items: [],
        notice: message,
      },
      { status: 200 }
    );
  }
}
