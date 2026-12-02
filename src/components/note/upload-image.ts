/**
 * 编辑器插图上传(浏览器侧)。
 *
 * 原来是 `"use server"` 的 Server Action `uploadNoteImage(noteId, base64, …)`:
 * 图片先在浏览器里编成 base64 字符串,再作为**单个超长参数**走 RSC 序列化 ——
 * Next 16 在这里会抛 `Maximum array nesting exceeded`(React #441),
 * 一张手机照片(>1MiB)就会踩到。画板保存是同一个根因,一起改成 Route Handler。
 *
 * 现在直接 POST multipart 到同源的 `/api/memos/<id>/image`:
 * 原始字节直传,没有 base64、没有 RSC 序列化。
 * 鉴权在服务端做(会话 + 笔记归属),PAT 不出服务端 —— 见
 * `src/app/api/memos/[uid]/image/route.ts`。
 */

export interface UploadedNoteImage {
  /** 附件原始文件名(不含路径)。 */
  filename: string;
  /** Markdown 图片可用的相对路径(/file/attachments/<id>)。 */
  url: string;
}

export async function uploadNoteImage(noteId: string, file: File): Promise<UploadedNoteImage> {
  const form = new FormData();
  form.set("file", file, file.name);
  form.set("filename", file.name);
  const res = await fetch(`/api/memos/${noteId}/image`, { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as Partial<UploadedNoteImage> & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "图片上传失败");
  return { filename: data.filename ?? file.name, url: data.url ?? "" };
}
