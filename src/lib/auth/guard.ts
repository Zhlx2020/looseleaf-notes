import { NextResponse } from "next/server";

import { MemosApiError, getMe, type MemosUser } from "@/lib/memos/client";

import { getSession, type Session } from "./session";

/**
 * Phase 27:管理权限收敛 —— BFF 的会话守卫。
 *
 * 为什么不能只信 cookie 里的 `user.role`:
 * `ll_session` 是 base64url(JSON),**没有签名**。任何人都能自己伪造一个
 * `{ user: { role: "ADMIN" } }` 的 cookie;如果分册写路由只看 cookie 的 role,
 * 伪造 cookie 就等于拿到了管理员写权限(分册写操作用的是服务端 PAT)。
 *
 * 所以这里把 session 里的 JWT 再交给 Memos 的 `GET /api/auth/me` 校验:
 * - JWT 无效/过期 -> 401
 * - role 以 **Memos 返回的**为准,而不是 cookie 里的
 *
 * 成本是每个管理请求多一次本地 Memos 往返;分册 CRUD 频率极低,值得。
 */

export type GuardResult =
  | { ok: true; session: Session; user: MemosUser }
  | { ok: false; response: NextResponse };

function unauthorized(message: string) {
  return NextResponse.json(
    { error: message, code: "AUTH_REQUIRED" },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

function forbidden(message: string) {
  return NextResponse.json(
    { error: message, code: "FORBIDDEN" },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/** 需要登录:会话存在且 JWT 在 Memos 侧仍然有效。 */
export async function requireUser(): Promise<GuardResult> {
  const session = await getSession();
  if (!session) {
    return { ok: false, response: unauthorized("请先登录") };
  }

  try {
    const result = await getMe(session.token);
    if (!result?.user?.username) {
      return { ok: false, response: unauthorized("登录已过期,请重新登录") };
    }
    return { ok: true, session, user: result.user };
  } catch (error) {
    if (error instanceof MemosApiError && (error.code === 16 || error.status === 401)) {
      return { ok: false, response: unauthorized("登录已过期,请重新登录") };
    }
    // Memos 不可用是服务端问题,不能误报成「未登录」。
    return {
      ok: false,
      response: NextResponse.json(
        { error: "暂时无法校验登录状态,请稍后再试", code: "AUTH_UNAVAILABLE" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
}

/** 需要管理员:**以 Memos 返回的 role 为准**,普通用户一律 403。 */
export async function requireAdmin(): Promise<GuardResult> {
  const result = await requireUser();
  if (!result.ok) return result;
  if (result.user.role !== "ADMIN") {
    return { ok: false, response: forbidden("仅管理员可以管理分册") };
  }
  return result;
}
