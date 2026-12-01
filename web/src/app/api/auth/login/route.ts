import { NextResponse } from "next/server";
import { createOAuthState, getOAuthConfig } from "@/lib/zhihu/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = getOAuthConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        configured: false,
        message:
          "知乎 OAuth App ID / App Key 将在 12 月 5 日赛事页面建项后分配。当前无需登录即可完整体验实时双源核验功能。",
      },
      { status: 501 }
    );
  }

  const state = createOAuthState();
  const authorizeUrl = new URL("https://openapi.zhihu.com/authorize");
  authorizeUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  authorizeUrl.searchParams.set("app_id", cfg.appId);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl.toString());
  response.cookies.set("zhiverify_oauth_intent", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/",
  });
  return response;
}
