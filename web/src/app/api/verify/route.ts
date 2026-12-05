import { cookies } from "next/headers";
import { runVerifyPipeline } from "@/lib/llm/pipeline";
import { getSession, SESSION_COOKIE_NAME } from "@/lib/zhihu/oauth";
import { ZhihuApiError } from "@/lib/zhihu/client";
import type { VerifyStreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: {
    input?: string;
    scope?: "full" | "quote";
    contextTitle?: string;
    bypassCache?: boolean;
  } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求体须为合法 JSON" }, { status: 400 });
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

  const scope: "full" | "quote" = body.scope === "quote" ? "quote" : "full";
  const contextTitle =
    typeof body.contextTitle === "string"
      ? body.contextTitle.trim().slice(0, 160)
      : undefined;

  const cookieStore = await cookies();
  const session = getSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  const followeeNames = session?.user.followeeNames || [];

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: VerifyStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          // client disconnected
        }
      };

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          clearInterval(heartbeat);
        }
      }, 4000);

      try {
        await runVerifyPipeline(input, {
          scope,
          contextTitle,
          bypassCache: Boolean(body.bypassCache),
          followeeNames,
          onEvent: send,
        });
      } catch (err) {
        const message =
          err instanceof ZhihuApiError
            ? err.message
            : err instanceof Error
            ? err.message
            : "核验管线发生未知错误";
        const code =
          err instanceof ZhihuApiError && err.code
            ? String(err.code)
            : undefined;
        send({ type: "error", message, code });
      } finally {
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
