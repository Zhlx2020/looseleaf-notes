/**
 * 笔记状态 -> Looseleaf 贴纸名的映射。
 * 放在 meta.ts 旁边(CLAUDE.md §3.6):元数据里只存状态名,渲染时再翻成贴纸,
 * 这样换贴纸不会牵动存量数据。
 *
 * 贴纸名必须是 src/lib/ink/art/stickers 里真实存在的名字,
 * 否则 <Sticker> 会静默返回 null。
 */

import { hasSticker, stickerLabel } from "@/lib/ink/recipes/sticker-ink";

/** 我们支持的笔记状态。存进 meta.sticker 的值。 */
export const NOTE_STATUSES = [
  "idea",
  "new",
  "todo",
  "draft",
  "wip",
  "urgent",
  "question",
  "done",
  "approved",
  "paid",
  "received",
  "void",
] as const;

export type NoteStatus = (typeof NOTE_STATUSES)[number];

/** 状态 -> Looseleaf 贴纸名。 */
const STICKER_BY_STATUS: Record<NoteStatus, string> = {
  idea: "thinking-face",
  new: "stamp-new",
  todo: "exclamation-badge",
  draft: "stamp-draft",
  wip: "highlighter",
  urgent: "stamp-urgent",
  question: "question-badge",
  done: "done",
  approved: "stamp-approved",
  paid: "stamp-paid",
  received: "stamp-received",
  void: "stamp-void",
};

/** 状态的中文标签,给正文层读屏 / 可见文字用。 */
const LABEL_BY_STATUS: Record<NoteStatus, string> = {
  idea: "灵感",
  new: "新建",
  todo: "待办",
  draft: "草稿",
  wip: "进行中",
  urgent: "紧急",
  question: "待确认",
  done: "完成",
  approved: "已通过",
  paid: "已支付",
  received: "已收到",
  void: "作废",
};

/** 是否是合法状态。 */
export function isNoteStatus(value: unknown): value is NoteStatus {
  return typeof value === "string" && (NOTE_STATUSES as readonly string[]).includes(value);
}

/** 状态 -> 贴纸名;未知状态返回 null(渲染时跳过,不留空壳)。 */
export function stickerForStatus(status: unknown): string | null {
  if (!isNoteStatus(status)) return null;
  return STICKER_BY_STATUS[status];
}

/** 状态 -> 中文标签;未知状态返回 null。 */
export function labelForStatus(status: unknown): string | null {
  if (!isNoteStatus(status)) return null;
  return LABEL_BY_STATUS[status];
}

/** Resolve a sticker for rendering without conflating catalog names and legacy status names. */
export function stickerForMeta(meta: { sticker?: unknown; stickerName?: unknown }): string | null {
  if (typeof meta.stickerName === "string" && hasSticker(meta.stickerName)) return meta.stickerName;
  return stickerForStatus(meta.sticker);
}

/** Accessible label for either a direct catalog sticker or a legacy status. */
export function stickerLabelForMeta(meta: { sticker?: unknown; stickerName?: unknown }): string | null {
  if (typeof meta.stickerName === "string" && hasSticker(meta.stickerName)) return stickerLabel(meta.stickerName);
  return labelForStatus(meta.sticker);
}
