import { NextResponse } from "next/server";

import { getSession, SESSION_COOKIE } from "@/lib/auth/session";
import { signOut } from "@/lib/memos/client";

/**
 * POST /api/auth/signout —— 清掉 HttpOnly session cookie。
 *
 * 实测:Memos 的 `/api/auth/signout` 返回 200 但不会让 JWT 立即失效
 * (同一 token 之后仍能调 /api/auth/me),所以真正的退出动作是清 cookie。
 * 顺手通知 Memos 只是保持官方语义,失败也不影响退出。
 */
export async function POST() {
  const session = await getSession();
  if (session) {
    await signOut(session.token).catch(() => {});
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
