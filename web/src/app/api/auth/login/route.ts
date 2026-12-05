import { NextResponse } from "next/server";
import {
  createOAuthState,
  getOAuthConfig,
  OAUTH_INTENT_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = getOAuthConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        configured: false,
        message:
          "当前预览环境暂未启用知乎 OAuth 登录，无需登录即可完整体验实时双源核验功能。",
      },
      { status: 501 }
    );
  }

  const { state, cookieValue } = createOAuthState();
  const authorizeUrl = new URL("https://openapi.zhihu.com/authorize");
  authorizeUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  authorizeUrl.searchParams.set("app_id", cfg.appId);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("state", state);

  const isProd = process.env.NODE_ENV === "production";
  const response = NextResponse.redirect(authorizeUrl.toString());
  response.cookies.set(OAUTH_INTENT_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
    maxAge: 600,
    path: "/",
  });
  return response;
}
