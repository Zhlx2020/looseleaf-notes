import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";

/**
 * GET /api/auth/session —— 顶栏用户区用。
 *
 * 会话在 HttpOnly cookie 里,浏览器 JS 读不到,所以顶栏通过这个端点拿
 * 「当前是否登录 / 是谁」。返回的只有展示信息,不含 token。
 */
export async function GET() {
  const session = await getSession();
  return NextResponse.json(
    { user: session?.user ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
