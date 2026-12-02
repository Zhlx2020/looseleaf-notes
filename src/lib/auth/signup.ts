import { call, type MemosUser } from "@/lib/memos/client";

/**
 * Phase 27:开放注册 —— 用服务端 PAT 调 Memos `POST /api/users` 建号。
 *
 * 安全红线(不可协商):
 * - **role 硬编码 USER**。调用方传进来的任何 role 字段都不读、不转发。
 * - 用户名/密码在这里再做一次白名单校验(路由层已经校验,这里是纵深防御)。
 * - PAT 只在服务端使用,建号响应里的 password 永远是空串,不会回给浏览器。
 *
 * 实测契约(scripts/probe-phase27.py):
 * - `POST /api/users` body = `{ username, password, role }`(扁平 User)
 * - 成功 200,返回完整 User,`role` 就是传入值
 * - 重名 409 `{code:6, message:"username is already in use"}`
 * - 非法用户名 400 `{code:3, message:'invalid username "..."'}`
 * - Memos 自己允许弱密码("123" 也能建号),所以长度限制必须由我们做
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const USERNAME_RE = /^[A-Za-z0-9_]+$/;

export function validateUsername(value: unknown): string | null {
  if (typeof value !== "string") return "请输入用户名";
  const username = value.trim();
  if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) {
    return `用户名需 ${USERNAME_MIN}-${USERNAME_MAX} 个字符`;
  }
  if (!USERNAME_RE.test(username)) {
    return "用户名只能包含字母、数字和下划线";
  }
  return null;
}

export function validatePassword(value: unknown): string | null {
  if (typeof value !== "string") return "请输入密码";
  if (value.length < PASSWORD_MIN) return `密码至少 ${PASSWORD_MIN} 位`;
  if (value.length > PASSWORD_MAX) return `密码最多 ${PASSWORD_MAX} 位`;
  return null;
}

export interface CreateUserInput {
  username: string;
  password: string;
}

/**
 * 创建普通用户。**永远只传 role: "USER"** —— 这是本文件唯一与权限相关的地方,
 * 任何想让注册者成为管理员的需求都必须先改这条红线之外的东西。
 */
export function createRegularUser({ username, password }: CreateUserInput) {
  return call<MemosUser>("POST", "/api/users", {
    body: {
      username,
      password,
      role: "USER",
    },
  });
}
