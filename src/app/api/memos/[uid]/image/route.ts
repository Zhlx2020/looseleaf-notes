import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { MemosApiError, statusFor, updateMemo, uploadAttachment } from "@/lib/memos/client";
import { requireWriter } from "@/lib/memos/writer";

/**
 * 编辑器插图上传 —— `POST /api/memos/<uid>/image`。
 *
 * ## 为什么不是 Server Action
 *
 * 原先是 `uploadNoteImage(noteId, base64, filename, type)` 这个 Server Action:
 * 图片先在浏览器里编成 base64 字符串,再作为**单个超长参数**走 RSC 序列化 ——
 * Next 16 在这里会抛 `Maximum array nesting exceeded`(React #441)。
 * 一张手机照片(>1MiB)就会踩到,和画板保存是同一个根因。
 *
 * 改成同源 Route Handler + multipart:原始字节直传,不经过 base64,也就没有序列化层。
 *
 * ## 安全边界(与原 Server Action 逐条一致,没有放宽)
 *
 * - 必须登录(游客拒绝);用 session 里的**用户 JWT** 写,PAT 不出服务端。
 * - 只有笔记作者或 Memos 侧 ADMIN 能写(见 `lib/memos/writer.ts`)。
 * - 附件关联走 `PATCH ...?updateMask=attachments`(**整体替换**),
 *   所以先读当前列表再追加,别把用户自己挂的其它附件挤掉。
 */

const MAX_BYTES = 16 * 1024 * 1024; // 16MB

function fail(error: unknown) {
  if (error instanceof MemosApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: statusFor(error.code, error.status ?? 500) },
    );
  }
  const message = (error as Error).message ?? "上传失败";
  if (message.startsWith("AUTH_REQUIRED:")) {
    return NextResponse.json({ error: message.slice("AUTH_REQUIRED:".length), code: "AUTH_REQUIRED" }, { status: 401 });
  }
  if (message.startsWith("FORBIDDEN:")) {
    return NextResponse.json({ error: message.slice("FORBIDDEN:".length), code: "FORBIDDEN" }, { status: 403 });
  }
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function POST(request: Request, ctx: RouteContext<"/api/memos/[uid]/image">) {
  const { uid } = await ctx.params;
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "请先登录再上传图片", code: "AUTH_REQUIRED" }, { status: 401 });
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
    return NextResponse.json({ error: "图片文件为空" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "图片太大(上限 16MB)" }, { status: 413 });
  }

  const rawName = form.get("filename");
  // 文件名优先取调用方显式传的,其次取 multipart 那一份自带的文件名,最后兜底。
  const partName = typeof (file as File).name === "string" ? (file as File).name : "";
  const filename =
    (typeof rawName === "string" && rawName.trim() ? rawName.trim() : "") || partName.trim() || "image.png";

  try {
    const { token, memo } = await requireWriter(uid);
    const uploaded = await uploadAttachment(file, filename, file.type || "application/octet-stream", { token });
    const attachments = [...(memo.attachments ?? []), uploaded];
    await updateMemo(uid, { attachments }, "attachments", { token });

    const id = uploaded.name.split("/").pop() ?? "";
    return NextResponse.json({ filename: uploaded.filename, url: `/file/attachments/${id}` });
  } catch (error) {
    return fail(error);
  }
}
