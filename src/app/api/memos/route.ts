import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  MemosApiError,
  createMemo,
  listMemos,
  statusFor,
} from "@/lib/memos/client";
import { decodeMeta, encodeMeta } from "@/lib/memos/meta";
import { hasSticker } from "@/lib/ink/recipes/sticker-ink";
import { isNoteStatus } from "@/lib/memos/sticker-map";
import type { MemoMeta, MemoVisibility, Note } from "@/lib/memos/types";

/**
 * BFF:浏览器只跟本项目的 API 说话,Memos 的 PAT 永远留在服务端。
 */

/** 工作区列表每页条数。 */
const WORKSPACE_PAGE_SIZE = 20;

/**
 * 自造 Memos pageToken。契约实测见 src/lib/memos/workspace.ts 的 encodePageToken
 * 注释(protobuf `{limit, offset}` 的 base64;带 token 时 limit 优先于 pageSize 参数)。
 */
function encodePageToken(limit: number, offset: number): string {
  const varint = (n: number): number[] => {
    const out: number[] = [];
    let v = Math.max(0, Math.floor(n));
    do {
      let b = v & 0x7f;
      v = Math.floor(v / 128);
      if (v) b |= 0x80;
      out.push(b);
    } while (v);
    return out;
  };
  const bytes = [...[8, ...varint(limit)], ...[16, ...varint(offset)]];
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  return NextResponse.json({ error: (error as Error).message }, { status: 500 });
}

/** 写操作先过登录闸门(Phase 17)。读操作保持游客可见。 */
function unauthorized() {
  return NextResponse.json(
    { error: "请先登录再写笔记", code: "AUTH_REQUIRED" },
    { status: 401 },
  );
}

/** memo.name("memos/<id>") -> "<id>" */
function idOf(name: string): string {
  return name.split("/").pop() ?? "";
}

/** Memos memo -> 前端 note(剥离元数据标记,单独给出 meta)。 */
function toNote(memo: Awaited<ReturnType<typeof listMemos>>["memos"][number]): Note {
  const { meta, body } = decodeMeta(memo.content);
  return { ...memo, id: idOf(memo.name), content: body, meta };
}

/**
 * 组装 CEL filter。
 *
 * 实测结论(docs/spike-findings.md + probe-phase6*.py):
 * - 不带 filter 的列表**会包含子评论**,时间线只要顶层笔记,所以恒定加 `parent == null`
 * - `space == 'x'` 在 space 不存在时返回 404,不是空列表
 * - `space == null`(散页)实测可用;**`space != null` 会 400**
 * - `&&` / `||` 可组合;非法表达式返回 400
 * - tags 是 list,只能用 `"x" in tags`
 * - `content.contains('词')` 服务端 Unicode case-folded,中文可用
 */
function buildFilter(opts: {
  space?: string;
  loose?: boolean;
  creator?: string;
  visibility?: string;
  extra?: string;
}): string {
  const parts: string[] = ["parent == null"];
  if (opts.space) parts.push(`space == '${opts.space}'`);
  else if (opts.loose) parts.push("space == null");
  if (opts.creator) parts.push(`creator == '${opts.creator}'`);
  if (opts.visibility) parts.push(`visibility == '${opts.visibility}'`);
  if (opts.extra) parts.push(opts.extra);
  return parts.join(" && ");
}

/**
 * GET /api/memos —— 时间线 / 工作区列表。
 * 查询参数:
 * - space: 分册名(兼容旧参数)
 * - view: "all" | "loose" | "archive" | 分册 uuid(Phase 6)
 * - q: 搜索词(服务端 content.contains,剥引号;多词 AND)
 * - tag: 标签筛选("tag" in tags)
 * - state: NORMAL(默认)/ ARCHIVED(归档视图)/ ALL
 * - creator / visibility / filter(额外 CEL)/ pageSize / pageToken / page
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const space = url.searchParams.get("space") ?? undefined;
  const view = url.searchParams.get("view") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;
  const tag = url.searchParams.get("tag") ?? undefined;
  const creator = url.searchParams.get("creator") ?? undefined;
  const visibility = url.searchParams.get("visibility") ?? undefined;
  const pageSize = url.searchParams.get("pageSize");
  const pageToken = url.searchParams.get("pageToken") ?? undefined;
  const state = url.searchParams.get("state") ?? undefined;

  const size = pageSize === null ? undefined : Number(pageSize);
  if (size !== undefined && (!Number.isFinite(size) || size <= 0)) {
    return NextResponse.json({ error: "pageSize 必须是正整数" }, { status: 400 });
  }

  // 页码:page=1(默认)。注意 page 与 pageToken 互斥 —— 走 page 时由服务端
  // 按 WORKSPACE_PAGE_SIZE 自造 token;显式传 pageToken 的调用方优先(兼容旧契约)。
  const pageParam = url.searchParams.get("page");
  let page = 1;
  if (pageParam !== null && pageToken === undefined) {
    page = Number(pageParam);
    if (!Number.isInteger(page) || page < 1) {
      return NextResponse.json({ error: "page 必须是大于等于 1 的整数" }, { status: 400 });
    }
  }

  // view 参数展开成分册 CEL(loose -> space == null;其余 uuid -> space == 'spaces/uuid')
  let viewSpace: string | undefined;
  let loose = false;
  if (view === "loose") {
    loose = true;
  } else if (view && view !== "all" && view !== "archive") {
    viewSpace = `spaces/${view}`;
  }

  // 搜索与标签组合成额外 CEL;引号剥掉(contains 参数不支持转义)
  const celParts: string[] = [];
  if (q) {
    const words = q.replace(/["'`]/g, "").trim().split(/\s+/).filter(Boolean);
    for (const w of words) celParts.push(`content.contains('${w}')`);
  }
  if (tag) celParts.push(`'${tag}' in tags`);
  const composedExtra = celParts.join(" && ") || undefined;

  try {
    // 页码模式(走 ?page=):按 WORKSPACE_PAGE_SIZE 分页,并多拉一条探下一页。
    // 显式 pageToken 模式:保持旧透传契约,不套页码语义。
    if (pageToken !== undefined) {
      const result = await listMemos({
        filter: buildFilter({ space: viewSpace ?? space, loose, creator, visibility, extra: composedExtra }),
        state: state === "ARCHIVED" || state === "ALL" || state === "NORMAL" ? state : undefined,
        orderBy: "pinned desc, create_time desc",
        pageSize: size,
        pageToken,
      });
      return NextResponse.json({
        notes: result.memos.map(toNote),
        nextPageToken: result.nextPageToken || null,
      });
    }

    const pageSize = size ?? WORKSPACE_PAGE_SIZE;
    const offset = (page - 1) * pageSize;
    const [current, probe] = await Promise.all([
      listMemos({
        filter: buildFilter({ space: viewSpace ?? space, loose, creator, visibility, extra: composedExtra }),
        state: state === "ARCHIVED" || state === "ALL" || state === "NORMAL" ? state : undefined,
        orderBy: "pinned desc, create_time desc",
        pageSize,
        pageToken: page > 1 ? encodePageToken(pageSize, offset) : undefined,
      }),
      listMemos({
        filter: buildFilter({ space: viewSpace ?? space, loose, creator, visibility, extra: composedExtra }),
        state: state === "ARCHIVED" || state === "ALL" || state === "NORMAL" ? state : undefined,
        orderBy: "pinned desc, create_time desc",
        pageSize,
        pageToken: encodePageToken(pageSize + 1, offset),
      }),
    ]);
    return NextResponse.json({
      notes: current.memos.map(toNote),
      nextPageToken: current.nextPageToken || null,
      page,
      hasNext: probe.memos.length > pageSize,
    });
  } catch (error) {
    return fail(error);
  }
}

/**
 * POST /api/memos —— 新建。
 * body: { content, meta?: { sticker? }, space?, visibility? }
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return unauthorized();

  let body: {
    content?: unknown;
    meta?: unknown;
    space?: unknown;
    visibility?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  if (typeof body.content !== "string" || body.content.trim() === "") {
    return NextResponse.json({ error: "content 必填且不能为空" }, { status: 400 });
  }

  // meta 只接受白名单里的字段;未知字段直接忽略,不要把脏数据写进正文。
  const rawMeta = (body.meta ?? {}) as Record<string, unknown>;
  const meta: MemoMeta = {};
  if (isNoteStatus(rawMeta.sticker)) {
    meta.sticker = rawMeta.sticker;
  }
  if (typeof rawMeta.stickerName === "string" && hasSticker(rawMeta.stickerName)) {
    meta.stickerName = rawMeta.stickerName;
  }
  if (typeof rawMeta.pinned === "boolean") {
    meta.pinned = rawMeta.pinned;
  }

  // Phase 17:写入用当前用户的 JWT(Memos 记在当前用户名下)。默认 PROTECTED
  // 而不是 PRIVATE —— 共享工作区里,别人的 PRIVATE 笔记连服务端 PAT 都读不到,
  // 保存后会从首页消失;PROTECTED 对「已登录的 BFF(PAT)」可见,游客仍只是
  // 只读预览,不额外开读墙。
  const visibility: MemoVisibility =
    body.space !== undefined && body.space !== null
      ? "SPACE"
      : body.visibility === "PRIVATE" || body.visibility === "PROTECTED" || body.visibility === "PUBLIC"
        ? body.visibility
        : "PROTECTED";

  try {
    const memo = await createMemo(
      {
        content: encodeMeta(meta, body.content),
        visibility,
        ...(typeof body.space === "string" && body.space ? { space: body.space } : {}),
      },
      { token: session.token },
    );
    return NextResponse.json({ note: toNote(memo) }, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
