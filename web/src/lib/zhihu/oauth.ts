import crypto from "node:crypto";

export interface ZhihuSessionUser {
  uid: string; // int64 lossless string
  hashId?: string;
  fullname: string;
  headline?: string;
  avatarPath?: string;
  followeeNames: string[];
}

interface SessionRecord {
  user: ZhihuSessionUser;
  accessToken: string;
  expiresAt: number;
}

export const SESSION_COOKIE_NAME = "zhiverify_sid";
const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const globalForAuth = globalThis as unknown as {
  __zhiVerifySessions?: Map<string, SessionRecord>;
  __zhiVerifyOAuthStates?: Map<string, number>;
};

if (!globalForAuth.__zhiVerifySessions) {
  globalForAuth.__zhiVerifySessions = new Map();
}
if (!globalForAuth.__zhiVerifyOAuthStates) {
  globalForAuth.__zhiVerifyOAuthStates = new Map();
}

const sessions = globalForAuth.__zhiVerifySessions;
const oauthStates = globalForAuth.__zhiVerifyOAuthStates;

export function getOAuthConfig() {
  const appId = (process.env.ZHIHU_OAUTH_APP_ID || "").trim();
  const appKey = (process.env.ZHIHU_OAUTH_APP_KEY || "").trim();
  const redirectUri = (process.env.ZHIHU_OAUTH_REDIRECT_URI || "").trim();
  return {
    configured: Boolean(appId && appKey && redirectUri),
    appId,
    appKey,
    redirectUri,
  };
}

export function createOAuthState(): string {
  const state = crypto.randomBytes(16).toString("hex");
  oauthStates.set(state, Date.now() + STATE_TTL_MS);
  // prune expired states
  const now = Date.now();
  for (const [k, exp] of oauthStates.entries()) {
    if (exp < now) oauthStates.delete(k);
  }
  return state;
}

export function consumeOAuthState(state: string | null): boolean {
  if (!state) return false;
  const exp = oauthStates.get(state);
  oauthStates.delete(state);
  return Boolean(exp && exp >= Date.now());
}

export function createSession(
  user: ZhihuSessionUser,
  accessToken: string
): string {
  const sid = crypto.randomBytes(24).toString("hex");
  sessions.set(sid, {
    user,
    accessToken,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return sid;
}

export function getSession(sid: string | undefined): SessionRecord | undefined {
  if (!sid) return undefined;
  const rec = sessions.get(sid);
  if (!rec) return undefined;
  if (Date.now() > rec.expiresAt) {
    sessions.delete(sid);
    return undefined;
  }
  return rec;
}

export function deleteSession(sid: string | undefined): void {
  if (sid) sessions.delete(sid);
}

/**
 * Per Zhihu Hackathon OAuth spec:
 * `uid` from GET https://openapi.zhihu.com/user is int64 and may exceed JS MAX_SAFE_INTEGER.
 * Extract it from raw JSON text losslessly before JSON.parse.
 */
export function parseZhihuUserLosslessly(rawJsonText: string): ZhihuSessionUser | null {
  const uidMatch = rawJsonText.match(/"uid"\s*:\s*"?(\d+)"?/);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return null;
  }

  // Handle historical error payload e.g. {"code":404,"data":"User don't exist"}
  if (
    typeof parsed.code === "number" &&
    parsed.code !== 0 &&
    parsed.code !== 20000
  ) {
    return null;
  }

  const uid = uidMatch?.[1] || (parsed.uid ? String(parsed.uid) : "");
  const fullname = typeof parsed.fullname === "string" ? parsed.fullname : "";
  if (!uid && !fullname) return null;

  return {
    uid: uid || "unknown",
    hashId: typeof parsed.hash_id === "string" ? parsed.hash_id : undefined,
    fullname: fullname || "知乎用户",
    headline: typeof parsed.headline === "string" ? parsed.headline : undefined,
    avatarPath:
      typeof parsed.avatar_path === "string" ? parsed.avatar_path : undefined,
    followeeNames: [],
  };
}
