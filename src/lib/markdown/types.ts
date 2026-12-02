/**
 * 批注层的共享类型。
 *
 * 存储形态见 CLAUDE.md §5.2:批注以标准内联 HTML 存在正文里,
 * 渲染时由 markdown 管线把它们换成 Looseleaf 的批注组件。
 *
 * 这里刻意不 import `@/lib/memos/types` —— 那是共享层(BRIEF「不许改」),
 * 批注是渲染层的事,不该混进数据层的类型里。
 */

/** 存在正文里的 `span[data-annot]` 取值。 */
export const ANNOT_KINDS = ["highlight", "circle", "underline", "scribble"] as const;

export type AnnotKind = (typeof ANNOT_KINDS)[number];

/**
 * 渲染时识别的全部批注种类。
 * 比存储形态多一个 `strike` —— 删除线由 `<s>` / `<del>` 承载,不带 data-annot。
 */
export type MarkKind = AnnotKind | "strike";

export function isAnnotKind(value: unknown): value is AnnotKind {
  return typeof value === "string" && (ANNOT_KINDS as readonly string[]).includes(value);
}

export function isMarkKind(value: unknown): value is MarkKind {
  return value === "strike" || isAnnotKind(value);
}
