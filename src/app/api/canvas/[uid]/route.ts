import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { readCanvas, removeCanvas, requireWriter, saveCanvas } from "@/lib/canvas/persist";
import { MemosApiError, statusFor } from "@/lib/memos/client";

/**
 * 画板的同源 Route Handler —— `POST/GET/DELETE /api/canvas/<uid>`。
 *
 * ## 为什么不是 Server Action
 *
 * Next 16 的 RSC 序列化对「超长 base64 单参数」会抛
 * `Maximum array nesting exceeded`(React #441)。画板导出的 PNG 常常 >1MiB,
 * 编成 data URL 再当 Server Action 参数传回去就必崩。
 * Route Handler 收 multipart(原始字节),没有这层序列化 —— 图片直接落 Memos 附件。
 *
 * ## 安全边界(与原 Server Action 逐条一致,没有放宽)
 *
 * - 全部走同源,Cookie 同源自动带上;**PAT 只在服务端**,前端永远拿不到。
 * - 写:必须登录 → 用 session 里的用户 JWT 读写 → 只有笔记作者或 Memos 侧
 *   ADMIN 放行(见 `lib/canvas/persist.ts` 的 requireWriter)。
 *   cookie 里的 role 不可信,角色以 `GET /api/auth/me` 为准。
 * - 读:必须登录 → 用用户 JWT 读 memo(可见性由 Memos 裁剪);
 *   附件下载继续用服务端 PAT,只读不构成写越权。
 * - 请求体大小自己兜住(画板导出位图给到 16MB),避免变成无上限的写入口。
 */

const MAX_BYTES = 16 * 1024 * 1024; // 16MB

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  const message = (error as Error).message ?? "操作失败";
  // 鉴权类错误是动作自己抛的普通 Error,带前缀区分。
  if (message.startsWith("AUTH_REQUIRED:")) {
    return NextResponse.json({ error: message.slice("AUTH_REQUIRED:".length), code: "AUTH_REQUIRED" }, { status: 401 });
  }
  if (message.startsWith("FORBIDDEN:")) {
    return NextResponse.json({ error: message.slice("FORBIDDEN:".length), code: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ error: message }, { status: 500 });
}

/**
 * POST —— 上传画板位图。
 * body: multipart/form-data,字段 `file`(PNG 字节)+ `filename`(可选,默认 canvas.canvas.png)。
 */
export async function POST(request: Request, ctx: RouteContext<"/api/canvas/[uid]">) {
  const { uid } = await ctx.params;
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "请先登录再保存画板", code: "AUTH_REQUIRED" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "请求体必须是 multipart/form-data" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof Blob)) {
    return NextResponse.json({ error: "缺少 file 字段" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "画板数据为空" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "画板图片太大(上限 16MB)" }, { status: 413 });
  }

  const rawName = form.get("filename");
  // 文件名:调用方显式传的 → multipart 那一份自带的(客户端用 drawingFileName() 命名,
  // 以 .canvas.png 结尾,`isCanvasAttachment` 靠这个后缀认画板附件)→ 兜底。
  const partName = typeof (file as File).name === "string" ? (file as File).name : "";
  const filename =
    (typeof rawName === "string" && rawName.trim() ? rawName.trim() : "") || partName.trim() || "canvas.canvas.png";

  try {
    const saved = await saveCanvas(uid, file, filename);
    return NextResponse.json(saved);
  } catch (error) {
    return fail(error);
  }
}

/**
 * GET —— 取回画板位图(原始 PNG 字节)。
 * 没有画过 → 404(前端据此开一张新纸)。
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/canvas/[uid]">) {
  const { uid } = await ctx.params;
  try {
    const existing = await readCanvas(uid);
    if (!existing) {
      return NextResponse.json({ error: "这张笔记还没有画板" }, { status: 404 });
    }
    return new NextResponse(existing.blob, {
      status: 200,
      headers: {
        "Content-Type": existing.blob.type || "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

/** DELETE —— 删掉画板附件(保留用户自己挂的其他附件)。 */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/canvas/[uid]">) {
  const { uid } = await ctx.params;
  try {
    // 先过写闸门(会话 + 归属),再删。
    await requireWriter(uid);
    await removeCanvas(uid);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
