/**
 * 画板的服务端持久化逻辑(纯服务端模块,**不是** Server Action)。
 *
 * ## 为什么从 Server Action 挪到 Route Handler
 *
 * Next 16 的 RSC 序列化对「超长 base64 单参数」会抛
 * `Maximum array nesting exceeded`(React #441):一张 >1MiB 的 PNG 编成 data URL
 * 之后作为 Server Action 的参数传回服务端,序列化层就崩了 ——
 * `next.config.ts` 调大 `serverActions.bodySizeLimit` 也救不了(那是请求体上限,
 * 不是序列化上限)。
 *
 * 改走同源 Route Handler + multipart:图片以**原始字节**上传,
 * 中间不经过 base64,也就没有那层序列化。PAT 与鉴权仍然只在服务端。
 *
 * ## 鉴权(与原 Server Action 完全一致,不放宽)
 *
 * 1. 必须有 session —— 游客拒绝(否则等于借管理员 PAT 写)。
 * 2. 用 session 里的**用户 JWT** 读写,不用 PAT 写(实测普通用户 JWT 可走完整上传协议)。
 * 3. 只有 `memo.creator` 是本人、或 Memos 侧 `role=ADMIN` 才放行。
 *    角色以 `GET /api/auth/me` 的返回为准 —— `ll_session` 是未签名 base64url(JSON),
 *    cookie 里的 role/username 都能伪造,不能作为授权依据。
 */

import { getSession } from "@/lib/auth/session";
import { getMemo, updateMemo, uploadAttachment } from "@/lib/memos/client";
import type { MemosAttachment, MemosMemo } from "@/lib/memos/types";
import { requireWriter } from "@/lib/memos/writer";
import { CANVAS_SUFFIX, type SavedDrawing } from "./constants";

/** 写闸门在共享模块里(画板与编辑器插图共用同一套鉴权)。 */
export { requireWriter };

function env(): { base: string; pat: string } {
  const base = process.env.MEMOS_BASE_URL;
  const pat = process.env.MEMOS_PAT;
  if (!base || !pat) throw new Error("MEMOS_BASE_URL / MEMOS_PAT 未配置");
  return { base: base.replace(/\/+$/, ""), pat };
}

/** "attachments/<id>" -> "<id>" */
function attachmentId(name: string): string {
  return name.split("/").pop() ?? "";
}

function isCanvasAttachment(a: MemosAttachment): boolean {
  return a.filename.endsWith(CANVAS_SUFFIX);
}

/** 最新的画板附件(理论上每次保存都会替换成一条,这里防御历史脏数据)。 */
async function latestCanvas(memo: MemosMemo): Promise<MemosAttachment | null> {
  const canvases = memo.attachments.filter(isCanvasAttachment).sort((a, b) => (a.createTime < b.createTime ? 1 : -1));
  return canvases[0] ?? null;
}

/**
 * 读回画板位图(原始字节)。
 *
 * 附件下载保留服务端 PAT:读不构成写越权(任务书允许)。
 * 返回 null = 这条笔记还没画过。
 */
export async function readCanvas(noteId: string): Promise<{ blob: Blob; filename: string } | null> {
  const session = await getSession();
  if (!session) throw new Error("AUTH_REQUIRED:请先登录");

  // 用当前用户 JWT 读 memo:Memos 会按可见性裁剪(读不到就报错)。
  const memo = await getMemo(noteId, { token: session.token });
  const target = await latestCanvas(memo);
  if (!target) return null;

  const { base, pat } = env();
  const res = await fetch(`${base}/file/attachments/${attachmentId(target.name)}`, {
    headers: { Authorization: `Bearer ${pat}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`读取画板附件失败(HTTP ${res.status})`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: target.type || "image/png" }),
    filename: target.filename,
  };
}

/**
 * 保存画板:上传 PNG,把新快照追加到 memo 的附件列表。
 *
 * 旧快照必须保留:正文仍引用旧附件,若在 updateMask=attachments 时剔除,
 * Memos 会以 managed image attachment must be bound to the memo 拒绝整个更新。
 */
export async function saveCanvas(noteId: string, blob: Blob, filename: string): Promise<SavedDrawing> {
  const { token, memo } = await requireWriter(noteId);
  if (blob.size === 0) throw new Error("画板数据为空");

  // 上传与 memo 写入都用当前用户 JWT(实测普通用户 JWT 可完整走上传协议)。
  const uploaded = await uploadAttachment(blob, filename, blob.type || "image/png", { token });
  await updateMemo(noteId, { attachments: [...memo.attachments, uploaded] }, "attachments", {
    token,
  });

  // 画板保存后自动插入正文(已有引用则不重复)。失败不阻断画板保存。
  await appendCanvasReference(noteId, token).catch(() => {});

  return { attachmentName: uploaded.name, filename: uploaded.filename };
}

/** 删除 memo 上的画板附件(保留用户自己挂的其他附件)。 */
export async function removeCanvas(noteId: string): Promise<void> {
  const { token, memo } = await requireWriter(noteId);
  const kept = memo.attachments.filter((a) => !isCanvasAttachment(a));
  if (kept.length === memo.attachments.length) return;
  await updateMemo(noteId, { attachments: kept }, "attachments", { token });
}

/**
 * 画板保存成功后,把画板图追加进正文流。
 *
 * 契约(实测见 docs/spike-findings.md):正文里的图片引用是 `![alt](相对路径)`,
 * 相对路径 `/file/attachments/<id>` 会被 markdown 渲染管线放行。
 * 这里取最新的画板附件,若正文尚无该附件引用则追加。
 *
 * 渲染形态:画板图走现有 `![...](...)` 管线 -> Polaroid(宝丽来)组件渲染
 * (render-extra.tsx 的 `components.img`)。与用户上传的插图同一条视觉路径,一致。
 *
 * 不导出 —— 它是 saveCanvas 的内部步骤,导出即等于多暴露一个
 * 可被浏览器直接调用、能改任意 memo 正文的入口。身份/归属校验
 * 已在 saveCanvas 的 requireWriter 中完成。
 */
async function appendCanvasReference(noteId: string, token: string): Promise<void> {
  const memo = await getMemo(noteId, { token });
  const target = await latestCanvas(memo);
  if (!target) return;

  const id = attachmentId(target.name);
  const url = `/file/attachments/${id}`;

  // 已有引用(按附件 id 或完整相对路径)则不重复追加
  if (memo.content.includes(id) || memo.content.includes(url)) return;

  const separator = memo.content.endsWith("\n") ? "\n" : "\n\n";
  const next = `${memo.content}${separator}![画板](${url})`;
  await updateMemo(noteId, { content: next }, "content", { token });
}
