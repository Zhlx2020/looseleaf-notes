import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { MemosApiError, createMemo, statusFor } from "@/lib/memos/client";

/**
 * 评论 = 带 parent 的 Memo(Memos 原生 replies)。契约实测见
 * scripts/probe-phase17*.py 与 docs/phase17/FINDINGS.md:
 *
 * - 创建:`POST /api/memos` body `{content, parent:"memos/<id>", visibility}`
 *   —— parent 必须是完整的 `memos/<id>`,裸 id 会 400。
 * - 列表:`GET /api/memos?filter=parent == 'memos/<id>'`;`?parent=` query
 *   参数**不存在**(会被忽略,返回默认列表)。
 * - 评论默认 PRIVATE,只有作者自己看得到;用 **PROTECTED** 写入,服务端 PAT
 *   才能在其他用户名下读到评论(实测 qoder PAT 能看到 probe 用户写的 PROTECTED 评论)。
 * - 非属主不能评论别人的 PRIVATE 笔记(403 permission denied)。
 */

const MAX_LENGTH = 2000;

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    // 7 = permission denied:父笔记对当前用户不可见(Memos 的可见性语义)。
    if (error.code === 7) {
      return NextResponse.json(
        { error: "没有权限在这张笔记下评论(它可能被设为私有)" },
        { status: 403 },
      );
    }
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  return NextResponse.json({ error: (error as Error).message }, { status: 500 });
}

function toComment(memo: {
  name: string;
  creator: string;
  content: string;
  createTime: string;
  parent?: string;
}) {
  return {
    id: memo.name.split("/").pop() ?? "",
    creator: memo.creator,
    content: memo.content,
    createTime: memo.createTime,
    parent: memo.parent ?? null,
  };
}

/** POST /api/memos/[uid]/comments —— 登录用户发表评论。 */
export async function POST(request: Request, ctx: RouteContext<"/api/memos/[uid]/comments">) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "请先登录再评论", code: "AUTH_REQUIRED" },
      { status: 401 },
    );
  }

  const { uid } = await ctx.params;

  let body: { content?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  if (typeof body.content !== "string" || body.content.trim() === "") {
    return NextResponse.json({ error: "评论不能为空" }, { status: 400 });
  }
  if (body.content.length > MAX_LENGTH) {
    return NextResponse.json({ error: `评论最多 ${MAX_LENGTH} 字` }, { status: 400 });
  }

  try {
    const memo = await createMemo(
      {
        content: body.content.trim(),
        parent: `memos/${uid}`,
        visibility: "PROTECTED",
      },
      { token: session.token },
    );
    return NextResponse.json({ comment: toComment(memo) }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
