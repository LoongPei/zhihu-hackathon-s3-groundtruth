import crypto from "node:crypto";
import { getAccessSecret } from "@/lib/zhihu/client";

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
export const OAUTH_INTENT_COOKIE_NAME = "zhiverify_oauth_intent";
const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const globalForAuth = globalThis as unknown as {
  __zhiVerifySessions?: Map<string, SessionRecord>;
  __zhiVerifyOAuthStates?: Map<string, number>;
  __zhiVerifyEphemeralKey?: string;
};

if (!globalForAuth.__zhiVerifySessions) {
  globalForAuth.__zhiVerifySessions = new Map();
}
if (!globalForAuth.__zhiVerifyOAuthStates) {
  globalForAuth.__zhiVerifyOAuthStates = new Map();
}
if (!globalForAuth.__zhiVerifyEphemeralKey) {
  globalForAuth.__zhiVerifyEphemeralKey = crypto.randomBytes(32).toString("hex");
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

function getSigningKey(): string {
  const seed = getOAuthConfig().appKey || getAccessSecret();
  if (seed.length >= 12) {
    return crypto
      .createHash("sha256")
      .update(`zhiverify-session:${seed}`)
      .digest("hex");
  }
  return globalForAuth.__zhiVerifyEphemeralKey!;
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSigningKey())
    .update(payloadB64)
    .digest("base64url");
}

function encodeSignedToken(obj: unknown): string {
  const payloadB64 = Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `v1.${payloadB64}.${sig}`;
}

function decodeSignedToken<T>(token: string | undefined | null): T | null {
  if (!token || !token.startsWith("v1.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payloadB64, sig] = parts;
  const expected = signPayload(payloadB64);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const raw = Buffer.from(payloadB64, "base64url").toString("utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function createOAuthState(): { state: string; cookieValue: string } {
  const state = crypto.randomBytes(16).toString("hex");
  const exp = Date.now() + STATE_TTL_MS;
  oauthStates.set(state, exp);
  const now = Date.now();
  for (const [k, expiry] of oauthStates.entries()) {
    if (expiry < now) oauthStates.delete(k);
  }
  const cookieValue = encodeSignedToken({ state, exp });
  return { state, cookieValue };
}

export function verifyOAuthState(
  returnedState: string | null,
  intentCookieValue: string | null
): boolean {
  // 1. Stateless signed cookie validation (works across serverless instances)
  const decoded = decodeSignedToken<{ state?: string; exp?: number }>(
    intentCookieValue
  );
  if (decoded?.state && typeof decoded.exp === "number" && decoded.exp >= Date.now()) {
    // Also clean local map if present
    oauthStates.delete(decoded.state);
    if (!returnedState) return true;
    return returnedState === decoded.state;
  }

  // 2. Fallback to in-memory state check (same-instance compatibility)
  const candidate = returnedState || intentCookieValue;
  if (!candidate) return false;
  const exp = oauthStates.get(candidate);
  oauthStates.delete(candidate);
  return Boolean(exp && exp >= Date.now());
}

export function createSession(
  user: ZhihuSessionUser,
  accessToken: string
): string {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  // Compact signed cookie payload (never stores accessToken in cookie!)
  const compactUser: ZhihuSessionUser = {
    uid: user.uid,
    hashId: user.hashId,
    fullname: user.fullname.slice(0, 48),
    headline: user.headline?.slice(0, 80),
    avatarPath: user.avatarPath?.slice(0, 200),
    followeeNames: (user.followeeNames || []).slice(0, 40),
  };
  const signedToken = encodeSignedToken({ u: compactUser, exp: expiresAt });

  // Also cache in-memory for fast lookup if same instance handles follow-up requests
  sessions.set(signedToken, { user: compactUser, accessToken, expiresAt });
  return signedToken;
}

export function getSession(sid: string | undefined): SessionRecord | undefined {
  if (!sid) return undefined;
  const mem = sessions.get(sid);
  if (mem) {
    if (Date.now() > mem.expiresAt) {
      sessions.delete(sid);
      return undefined;
    }
    return mem;
  }

  const decoded = decodeSignedToken<{ u?: ZhihuSessionUser; exp?: number }>(sid);
  if (decoded?.u && typeof decoded.exp === "number" && decoded.exp >= Date.now()) {
    return {
      user: decoded.u,
      accessToken: "",
      expiresAt: decoded.exp,
    };
  }
  return undefined;
}

export function deleteSession(sid: string | undefined): void {
  if (sid) sessions.delete(sid);
}

/**
 * Resolve public request origin behind reverse proxies (CloudBase / Nginx / CDN).
 */
export function resolvePublicOrigin(request: Request, explicitBase?: string): string {
  if (explicitBase && explicitBase.trim()) {
    return explicitBase.trim().replace(/\/+$/, "");
  }
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, "");
  }
  return new URL(request.url).origin.replace(/\/+$/, "");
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

  const target =
    parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : parsed;

  const uid = uidMatch?.[1] || (target.uid ? String(target.uid) : "");
  const fullname = typeof target.fullname === "string" ? target.fullname : "";
  if (!uid && !fullname) return null;

  return {
    uid: uid || "unknown",
    hashId: typeof target.hash_id === "string" ? target.hash_id : undefined,
    fullname: fullname || "知乎用户",
    headline: typeof target.headline === "string" ? target.headline : undefined,
    avatarPath:
      typeof target.avatar_path === "string" ? target.avatar_path : undefined,
    followeeNames: [],
  };
}
