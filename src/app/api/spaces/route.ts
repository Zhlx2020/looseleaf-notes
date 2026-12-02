import { NextResponse } from "next/server";
import { requireAdmin, requireUser } from "@/lib/auth/guard";
import { MemosApiError, statusFor } from "@/lib/memos/client";
import { createSpace, listSpaces } from "@/lib/memos/spaces";

/**
 * BFF:分册(Memos Space)的列表与创建。
 * PAT 留在服务端,浏览器只跟本项目的 API 说话。
 *
 * Phase 27 权限收敛:
 * - GET  —— 登录用户即可(读列表)
 * - POST —— **必须 ADMIN session**;普通用户 403
 *
 * 注意:Memos 自己的分册模型是「谁建谁是该 space 的 admin」,普通用户其实
 * 也能在 Memos 层新建自己的分册。本 BFF 有意比 Memos 更严:注册用户不得
 * 通过本应用增删改任何分册。
 */

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  return NextResponse.json({ error: (error as Error).message }, { status: 500 });
}

/** GET /api/spaces —— 分册列表(登录用户)。 */
export async function GET() {
  const guard = await requireUser();
  if (!guard.ok) return guard.response;

  try {
    const result = await listSpaces();
    return NextResponse.json({ spaces: result.spaces ?? [] });
  } catch (error) {
    return fail(error);
  }
}

/** POST /api/spaces —— 新建分册(仅 ADMIN)。body: { title } */
export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: { title?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "分册名不能为空" }, { status: 400 });
  }
  if (title.length > 24) {
    return NextResponse.json({ error: "分册名最多 24 个字" }, { status: 400 });
  }
  try {
    const space = await createSpace(title);
    return NextResponse.json({ space }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
