import { cookies } from "next/headers";
import { connection } from "next/server";

import type { MemosUser } from "@/lib/memos/client";

/**
 * Phase 17 登录会话 —— HttpOnly cookie 里放 Memos 返回的 JWT。
 *
 * 实测契约(scripts/probe-phase17.py):
 * - `POST /api/auth/signin` 返回 `{ user, accessToken, accessTokenExpireTime }`,
 *   **不返回 Set-Cookie** —— 所以会话 cookie 由我们自己的 BFF 签发。
 * - JWT 可以直接当 `Authorization: Bearer` 调 Memos(写操作会记在当前用户名下)。
 * - JWT 有效期约 15 分钟;`POST /api/auth/signout` 不会让 JWT 立即失效,
 *   退出登录靠清掉这个 cookie。
 *
 * 续期从简:不滚动续期,cookie 与 JWT 同时过期;过期后写操作返回 401,
 * 顶栏会重新显示「登录」。
 */

export const SESSION_COOKIE = "ll_session";

/** 写进顶栏/评论区的最小用户信息。 */
export interface SessionUser {
  /** `users/<username>` */
  name: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: string;
}

export interface Session {
  token: string;
  user: SessionUser;
  /** 毫秒时间戳(与 JWT 的 accessTokenExpireTime 对齐)。 */
  expiresAt: number;
}

/** MemosUser -> 会话里的用户(丢掉 email/state/password 等无关字段)。 */
export function toSessionUser(user: MemosUser): SessionUser {
  return {
    name: user.name,
    username: user.username,
    displayName: user.displayName || user.username,
    avatarUrl: user.avatarUrl ?? "",
    role: user.role ?? "USER",
  };
}

/** `2026-12-01T09:42:11.070029900Z`(纳秒)JS 只认到毫秒,截断后再解析。 */
export function parseMemosTime(value: string | undefined | null): number | null {
  if (!value) return null;
  const normalized = value.replace(/(\.\d{3})\d+Z$/, "$1Z");
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

export function encodeSession(session: Session): string {
  return Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
}

export function decodeSession(raw: string | undefined): Session | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<Session>;
    if (
      typeof parsed.token !== "string" ||
      !parsed.token ||
      typeof parsed.expiresAt !== "number" ||
      !parsed.user ||
      typeof parsed.user.username !== "string"
    ) {
      return null;
    }
    return parsed as Session;
  } catch {
    return null;
  }
}

/** 服务端读取当前会话;过期或格式不对一律视为未登录。 */
export async function getSession(): Promise<Session | null> {
  // Phase 37:会话天然是「每请求」的,先声明动态渲染再读 cookie / 判过期。
  // 否则 dev 的预渲染校验会在 `/note/new` 这类页面执行到这里,`Date.now()` 触发
  // `Date.now() while prerendering` 警告。`connection()` 在预渲染期会挂起(不执行后续代码),
  // 在请求期(含 Route Handler / Server Action)直接 resolve —— 过期判定逻辑不变。
  await connection();
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) return null;
  return session;
}

/** 写 cookie 的属性:HttpOnly + SameSite=Lax,生产环境才加 Secure。 */
export function sessionCookieOptions(expiresAt: number) {
  const seconds = Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
    maxAge: seconds,
  };
}

/**
 * 登录后回跳地址只接受站内相对路径,防止 `//evil.com` 之类的开放重定向。
 */
export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  const next = value.trim();
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\") || /[\r\n]/.test(next)) return fallback;
  return next;
}
