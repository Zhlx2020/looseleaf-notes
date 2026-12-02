import { NextResponse } from "next/server";

import {
  SESSION_COOKIE,
  encodeSession,
  parseMemosTime,
  sessionCookieOptions,
  toSessionUser,
} from "@/lib/auth/session";
import { MemosApiError, signInWithPassword, statusFor } from "@/lib/memos/client";

/**
 * POST /api/auth/signin —— BFF 代理 Memos 登录,成功后在**我们自己的**响应上
 * 签发 HttpOnly session cookie。
 *
 * 契约实测(scripts/probe-phase17.py):
 * - body `{"passwordCredentials":{"username":"...","password":"..."}}`
 * - 成功 200 `{user, accessToken, accessTokenExpireTime}`,没有 Set-Cookie
 * - 密码错误 400 code 3 "unmatched username and password"
 *
 * 注意:用户密码只在这个请求里经过内存,不落 cookie、不写日志。
 */

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export async function POST(request: Request) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) {
    return NextResponse.json({ error: "请输入用户名和密码" }, { status: 400 });
  }
  if (username.length > 128 || password.length > 256) {
    return NextResponse.json({ error: "用户名或密码过长" }, { status: 400 });
  }

  try {
    const result = await signInWithPassword(username, password);
    const expiresAt =
      parseMemosTime(result.accessTokenExpireTime) ??
      Date.now() + FIFTEEN_MINUTES;

    const session = {
      token: result.accessToken,
      user: toSessionUser(result.user),
      expiresAt,
    };

    const response = NextResponse.json({ user: session.user });
    response.cookies.set(
      SESSION_COOKIE,
      encodeSession(session),
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (error) {
    if (error instanceof MemosApiError) {
      // Memos 用 code 3 表示用户名密码不匹配 —— 对外统一 401,不泄露哪个错了。
      if (error.status === 400 || error.code === 3) {
        return NextResponse.json({ error: "用户名或密码不正确" }, { status: 401 });
      }
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: statusFor(error.code, error.status ?? 500) },
      );
    }
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
