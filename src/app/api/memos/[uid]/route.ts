import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  MemosApiError,
  deleteMemo,
  getMemo,
  statusFor,
  updateMemo,
} from "@/lib/memos/client";
import { decodeMeta, encodeMeta } from "@/lib/memos/meta";
import { hasSticker } from "@/lib/ink/recipes/sticker-ink";
import { isNoteStatus } from "@/lib/memos/sticker-map";
import type { MemosMemo, MemoMeta, MemoVisibility, Note } from "@/lib/memos/types";

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  return NextResponse.json({ error: (error as Error).message }, { status: 500 });
}

/** 写操作先过登录闸门(Phase 17)。GET 保持游客可读。 */
function unauthorized() {
  return NextResponse.json(
    { error: "请先登录再修改笔记", code: "AUTH_REQUIRED" },
    { status: 401 },
  );
}

function idOf(name: string): string {
  return name.split("/").pop() ?? "";
}

/** Memos memo -> 前端 note。 */
function toNote(memo: MemosMemo): Note {
  const { meta, body } = decodeMeta(memo.content);
  return { ...memo, id: idOf(memo.name), content: body, meta };
}

/** GET /api/memos/[uid] */
export async function GET(_request: Request, ctx: RouteContext<"/api/memos/[uid]">) {
  const { uid } = await ctx.params;
  try {
    const memo = await getMemo(uid);
    return NextResponse.json({ note: toNote(memo) });
  } catch (error) {
    return fail(error);
  }
}

/**
 * PATCH /api/memos/[uid]
 * body: { content?, meta?, pinned?, visibility? }
 *
 * 只有实际出现的字段才进 updateMask —— Memos 会拒绝包含 name 的 mask
 * (实测:不带 mask → 400 "invalid update path: name")。
 * 多字段用逗号分隔,实测 `content,pinned` 可用。
 */
export async function PATCH(request: Request, ctx: RouteContext<"/api/memos/[uid]">) {
  const { uid } = await ctx.params;
  const session = await getSession();
  if (!session) return unauthorized();

  let body: {
    content?: unknown;
    meta?: unknown;
    pinned?: unknown;
    visibility?: unknown;
    space?: unknown;
    state?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  const mask: string[] = [];

  // 移至分册 / 移到散页:space 传 "spaces/<uuid>" 或 ""(空串 = 移出,实测可用)
  if (body.space !== undefined) {
    if (
      typeof body.space !== "string" ||
      (body.space !== "" && !/^spaces\/[A-Za-z0-9-]+$/.test(body.space))
    ) {
      return NextResponse.json({ error: "space 必须是 'spaces/<id>' 或空串" }, { status: 400 });
    }
    patch.space = body.space;
    mask.push("space");
    if (body.space === "") {
      // 移出分册时若 visibility=SPACE,要一并改回 PRIVATE,否则 Memos 报
      // 400 "SPACE visibility requires a space"(实测)
      try {
        const current = await getMemo(uid, { token: session.token });
        if (current.visibility === "SPACE") {
          patch.visibility = "PRIVATE";
          mask.push("visibility");
        }
      } catch (error) {
        return fail(error);
      }
    }
  }

  // content / meta 都要先知道当前值(元数据与正文在同一个字段里)
  if (body.content !== undefined || body.meta !== undefined) {
    let current: MemosMemo;
    try {
      current = await getMemo(uid, { token: session.token });
    } catch (error) {
      return fail(error);
    }
    const { meta: currentMeta, body: currentBody } = decodeMeta(current.content);

    let nextBody = currentBody;
    if (body.content !== undefined) {
      if (typeof body.content !== "string") {
        return NextResponse.json({ error: "content 必须是字符串" }, { status: 400 });
      }
      nextBody = body.content;
    }

    let nextMeta: MemoMeta = currentMeta;
    if (body.meta !== undefined) {
      if (!body.meta || typeof body.meta !== "object" || Array.isArray(body.meta)) {
        return NextResponse.json({ error: "meta 必须是对象" }, { status: 400 });
      }
      const raw = body.meta as Record<string, unknown>;
      nextMeta = { ...currentMeta };
      // 字段所有权:未传表示保留,传 null/空串表示清除。其他 meta 字段原样保留。
      if (Object.hasOwn(raw, "sticker")) {
        if (raw.sticker == null || raw.sticker === "") delete nextMeta.sticker;
        else if (isNoteStatus(raw.sticker)) nextMeta.sticker = raw.sticker;
        else return NextResponse.json({ error: "sticker 状态无效" }, { status: 400 });
      }
      if (Object.hasOwn(raw, "stickerName")) {
        if (raw.stickerName == null || raw.stickerName === "") delete nextMeta.stickerName;
        else if (typeof raw.stickerName === "string" && hasSticker(raw.stickerName)) {
          nextMeta.stickerName = raw.stickerName;
        } else return NextResponse.json({ error: "stickerName 不在贴纸目录中" }, { status: 400 });
      }
      if (Object.hasOwn(raw, "pinned")) {
        if (typeof raw.pinned !== "boolean") {
          return NextResponse.json({ error: "pinned 必须是布尔值" }, { status: 400 });
        }
        nextMeta.pinned = raw.pinned;
      }
    }

    patch.content = encodeMeta(nextMeta, nextBody);
    mask.push("content");
  }

  if (body.pinned !== undefined) {
    if (typeof body.pinned !== "boolean") {
      return NextResponse.json({ error: "pinned 必须是布尔值" }, { status: 400 });
    }
    patch.pinned = body.pinned;
    mask.push("pinned");
  }

  // 归档 / 取消归档(Phase 6 管理动作)
  if (body.state !== undefined) {
    if (body.state !== "NORMAL" && body.state !== "ARCHIVED") {
      return NextResponse.json({ error: "state 只接受 NORMAL / ARCHIVED" }, { status: 400 });
    }
    patch.state = body.state;
    mask.push("state");
  }

  if (body.visibility !== undefined) {
    const v = body.visibility;
    if (v !== "PRIVATE" && v !== "PROTECTED" && v !== "PUBLIC" && v !== "SPACE") {
      return NextResponse.json({ error: "visibility 取值非法" }, { status: 400 });
    }
    patch.visibility = v as MemoVisibility;
    mask.push("visibility");
  }

  if (mask.length === 0) {
    // 没有要改的字段 —— 直接回当前状态,不做空 PATCH。
    try {
      const current = await getMemo(uid, { token: session.token });
      return NextResponse.json({ note: toNote(current) });
    } catch (error) {
      return fail(error);
    }
  }

  try {
    const memo = await updateMemo(uid, patch, mask.join(","), { token: session.token });
    return NextResponse.json({ note: toNote(memo) });
  } catch (error) {
    return fail(error);
  }
}

/** DELETE /api/memos/[uid] */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/memos/[uid]">) {
  const { uid } = await ctx.params;
  const session = await getSession();
  if (!session) return unauthorized();

  try {
    await deleteMemo(uid, { token: session.token });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
