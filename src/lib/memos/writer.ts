/**
 * 笔记写操作的统一闸门 —— 会话 + 有效 JWT + 属主/管理员校验。
 *
 * 谁在用:
 * - `src/app/api/canvas/[uid]/route.ts`(画板保存 / 删除)
 * - `src/app/api/memos/[uid]/image/route.ts`(编辑器插图上传)
 *
 * 两者都是浏览器可直接调用的入口(同源、Cookie 自动带上),所以**必须**在动作内
 * 自己做鉴权,不能依赖「只有编辑器会调用它」。
 *
 * 三道闸门(与 Phase 36 的 Server Action 版本逐条一致,没有放宽):
 * 1. 无 session → 拒绝(游客不能借管理员 PAT 写)。
 * 2. 用 session 里的**用户 JWT** 读写 —— Memos 按用户身份裁剪可见性,
 *    写操作也记在当前用户名下(实测普通用户 JWT 可完整走附件上传协议)。
 * 3. 只有 `memo.creator` 是本人、或 Memos 侧 `role=ADMIN` 才放行。
 *    角色以 `GET /api/auth/me` 的返回为准 —— `ll_session` 是未签名
 *    base64url(JSON),cookie 里的 role/username 都能伪造,不能作为授权依据。
 */

import { getSession } from "@/lib/auth/session";
import { MemosApiError, getMe, getMemo, type MemosUser } from "@/lib/memos/client";
import type { MemosMemo } from "@/lib/memos/types";

export interface Writer {
  /** 当前用户的 JWT —— 用它读写 Memos,不用 PAT。 */
  token: string;
  user: MemosUser;
  memo: MemosMemo;
}

export async function requireWriter(noteId: string): Promise<Writer> {
  const session = await getSession();
  if (!session) throw new Error("AUTH_REQUIRED:请先登录");

  let user: MemosUser;
  let memo: MemosMemo;
  try {
    const me = await getMe(session.token);
    user = me.user;
    memo = await getMemo(noteId, { token: session.token });
  } catch (error) {
    if (error instanceof MemosApiError) {
      if (error.code === 16 || error.status === 401) {
        throw new Error("AUTH_REQUIRED:登录已过期,请重新登录");
      }
      if (error.code === 7 || error.status === 403) {
        throw new Error("FORBIDDEN:没有权限访问这张笔记");
      }
    }
    throw error;
  }

  if (user.role !== "ADMIN" && memo.creator !== user.name) {
    throw new Error("FORBIDDEN:没有权限修改这张笔记");
  }

  return { token: session.token, user, memo };
}
