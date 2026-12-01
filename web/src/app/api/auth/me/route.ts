import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  getOAuthConfig,
  getSession,
  SESSION_COOKIE_NAME,
} from "@/lib/zhihu/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = getOAuthConfig();
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = getSession(sid);

  return NextResponse.json({
    oauthConfigured: cfg.configured,
    authenticated: Boolean(session),
    user: session
      ? {
          uid: session.user.uid,
          fullname: session.user.fullname,
          headline: session.user.headline,
          avatarPath: session.user.avatarPath,
          followeeCount: session.user.followeeNames.length,
        }
      : null,
  });
}
