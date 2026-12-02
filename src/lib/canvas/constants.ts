/**
 * 画板共享常量与类型。
 *
 * 单独一个文件的原因:历史上画板的服务端动作是 `"use server"` 模块,
 * Next 要求那种模块**只能导出 async 函数** —— 常量与类型放在这里。
 * (画板的读写已改走 Route Handler,见 `src/app/api/canvas/[uid]/route.ts`;
 * 这个文件留着是因为 `CANVAS_SUFFIX` 被服务端持久化逻辑用来认画板附件。)
 */

/** 画板附件约定后缀 —— 只认这个后缀,不碰用户在 Memos 里挂的其他图片。 */
export const CANVAS_SUFFIX = ".canvas.png";

export interface SavedDrawing {
  attachmentName: string;
  filename: string;
}
