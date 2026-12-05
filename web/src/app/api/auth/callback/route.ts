import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { fetchAuthorizedFollowees } from "@/lib/zhihu/client";
import {
  createSession,
  getOAuthConfig,
  OAUTH_INTENT_COOKIE_NAME,
  parseZhihuUserLosslessly,
  resolvePublicOrigin,
  SESSION_COOKIE_NAME,
  verifyOAuthState,
} from "@/lib/zhihu/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cfg = getOAuthConfig();
  const url = new URL(request.url);
  const appBase = resolvePublicOrigin(request, process.env.NEXT_PUBLIC_APP_URL);

  if (!cfg.configured) {
    return NextResponse.redirect(`${appBase}/?auth=unconfigured`);
  }

  // Per verified Zhihu OAuth quirk: callback uses `authorization_code` (fallback to `code`)
  const authCode =
    url.searchParams.get("authorization_code") || url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const cookieStore = await cookies();
  const intentCookie = cookieStore.get(OAUTH_INTENT_COOKIE_NAME)?.value || null;

  if (!authCode) {
    return NextResponse.redirect(`${appBase}/?auth=missing_code`);
  }

  if (!verifyOAuthState(returnedState, intentCookie)) {
    return NextResponse.redirect(`${appBase}/?auth=invalid_state`);
  }

  try {
    const form = new URLSearchParams({
      app_id: cfg.appId,
      app_key: cfg.appKey,
      grant_type: "authorization_code",
      redirect_uri: cfg.redirectUri,
      code: authCode,
    });

    const tokenResp = await fetch("https://openapi.zhihu.com/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    const tokenJson = (await tokenResp.json()) as {
      access_token?: string;
      data?: { access_token?: string };
    };
    const accessToken =
      tokenJson?.access_token || tokenJson?.data?.access_token;
    if (!tokenResp.ok || !accessToken) {
      return NextResponse.redirect(`${appBase}/?auth=token_failed`);
    }

    const userResp = await fetch("https://openapi.zhihu.com/user", {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    const rawUserText = await userResp.text();
    const user = parseZhihuUserLosslessly(rawUserText);
    if (!userResp.ok || !user) {
      return NextResponse.redirect(`${appBase}/?auth=profile_failed`);
    }

  // Best-effort load followees for trust-circle highlighting (strict 1.2s budget to stay well under 3s SCF limit)
  user.followeeNames = await fetchAuthorizedFollowees(accessToken, 1200);

    const isProd = process.env.NODE_ENV === "production";
    const sid = createSession(user, accessToken);
    const response = NextResponse.redirect(`${appBase}/?auth=ok`);
    response.cookies.delete(OAUTH_INTENT_COOKIE_NAME);
    response.cookies.set(SESSION_COOKIE_NAME, sid, {
      httpOnly: true,
      sameSite: isProd ? "none" : "lax",
      secure: isProd,
      maxAge: 12 * 60 * 60,
      path: "/",
    });
    return response;
  } catch {
    return NextResponse.redirect(`${appBase}/?auth=error`);
  }
}
