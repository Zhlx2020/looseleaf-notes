import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/guard";
import { MemosApiError, statusFor } from "@/lib/memos/client";
import { deleteSpace, moveNotesToLoose, updateSpace } from "@/lib/memos/spaces";

/**
 * BFF:单个分册的重命名与删除。
 *
 * 删除分册**不级联删笔记**(ia-spec §4):先把里面的笔记移到「散页」,
 * 再删分册。返回被移动的笔记数,前端确认框明示。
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

/** PATCH /api/spaces/[uid] —— 重命名(仅 ADMIN)。body: { title } */
export async function PATCH(request: Request, ctx: RouteContext<"/api/spaces/[uid]">) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const { uid } = await ctx.params;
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
    const space = await updateSpace(uid, title);
    return NextResponse.json({ space });
  } catch (error) {
    return fail(error);
  }
}

/** DELETE /api/spaces/[uid] —— 删除分册(仅 ADMIN;笔记先移到散页,不级联删)。 */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/spaces/[uid]">) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const { uid } = await ctx.params;
  try {
    const moved = await moveNotesToLoose(uid);
    await deleteSpace(uid);
    return NextResponse.json({ ok: true, movedToLoose: moved });
  } catch (error) {
    return fail(error);
  }
}
