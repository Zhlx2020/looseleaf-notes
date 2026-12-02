import { NextResponse } from "next/server";

import {
  SESSION_COOKIE,
  encodeSession,
  parseMemosTime,
  sessionCookieOptions,
  toSessionUser,
} from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import {
  createRegularUser,
  validatePassword,
  validateUsername,
} from "@/lib/auth/signup";
import { MemosApiError, signInWithPassword, statusFor } from "@/lib/memos/client";

/**
 * POST /api/auth/signup —— 开放注册。
 *
 * 流程:
 * 1. 限流(同 IP 每分钟 ≤ 5 次)
 * 2. 用户名 / 密码校验
 * 3. 服务端 PAT 调 Memos `POST /api/users`,**role 硬编码 USER**
 * 4. 用同一套密码登录,签发 p17 的 HttpOnly session cookie(自动登录)
 *
 * 安全:
 * - 请求体里的任何 `role` / `isAdmin` 字段都不读取、不转发。
 * - 密码只在这个请求的内存里经过,不落日志、不进 cookie。
 * - 重名返回 409,不透露「这个用户名存在」以外的账号信息。
 */

const FIFTEEN_MINUTES = 15 * 60 * 1000;

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

export async function POST(request: Request) {
  const limit = checkRateLimit(`signup:${clientKey(request)}`);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "注册太频繁了,请稍后再试" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter), "Cache-Control": "no-store" } },
    );
  }

  let body: { username?: unknown; password?: unknown; role?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  // role 字段即使出现也绝不读取 —— 注册者只能是普通用户。
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  const usernameError = validateUsername(username);
  if (usernameError) {
    return NextResponse.json({ error: usernameError }, { status: 400 });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return NextResponse.json({ error: passwordError }, { status: 400 });
  }

  try {
    await createRegularUser({ username, password });

    // 自动登录:复用 p17 的 session 签发。万一登录失败,账号已经建好,
    // 告诉用户去登录页,而不是误报注册失败。
    let result: Awaited<ReturnType<typeof signInWithPassword>>;
    try {
      result = await signInWithPassword(username, password);
    } catch {
      return NextResponse.json(
        { error: "账号已创建,请前往登录页登录", created: true },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    }

    const expiresAt =
      parseMemosTime(result.accessTokenExpireTime) ?? Date.now() + FIFTEEN_MINUTES;
    const session = {
      token: result.accessToken,
      user: toSessionUser(result.user),
      expiresAt,
    };

    const response = NextResponse.json(
      { user: session.user },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(
      SESSION_COOKIE,
      encodeSession(session),
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (error) {
    if (error instanceof MemosApiError) {
      // 6 = 用户名已占用(Memos 返回 409 "username is already in use")
      if (error.code === 6) {
        return NextResponse.json({ error: "这个名字已经被占用了,换一个吧" }, { status: 409 });
      }
      // 3 = 参数非法(用户名格式等,Memos 侧兜底)
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: statusFor(error.code, error.status ?? 500) },
      );
    }
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
