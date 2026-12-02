"use client";

/**
 * 笔记分享图。
 *
 * 用法(在客户端组件里):
 * ```tsx
 * const blob = await shareNoteImage({ content: note.content, createTime: note.createTime, id: note.id });
 * const url = URL.createObjectURL(blob); // 或 downloadShareImage(blob)
 * ```
 *
 * 设计取舍:
 * - 只依赖 memo 的 `content` 字符串,不依赖 Phase 3 的 Markdown 渲染器 —— 这样两边可以并行推进。
 * - 正文里的 `<span data-annot="...">` 与 `<s>` 由本模块自己的解析器识别,
 *   再用 **同一套 Looseleaf ink recipes** 生成笔迹,所以分享图和页面上看到的一致。
 * - 纸面用 Looseleaf 的纸纹 data URI,而不是纯色,保住"纸"的质感。
 */

import { renderShareSvg, rasteriseShare, type RenderedShare, type ShareNoteInput } from "./render";
import { resolveShareTokens } from "./tokens";

export type { ShareNoteInput } from "./render";

/**
 * 把正文里引用的图片抓成 data URL。
 *
 * 为什么必须内联:分享图的 SVG 最终作为 `<img src="data:image/svg+xml,...">` 光栅化,
 * 这个上下文里 SVG 不能加载外部资源(浏览器安全限制),相对路径的
 * `/file/attachments/...` 会被吞掉。所以先把图片 fetch 成 base64 塞进 `<image href>`。
 *
 * 这也是分享图与屏幕之间「图片」这一项的形态对齐:两边都画同一张图,
 * 区别只是屏幕用 `<img>`、分享图用 `<image>` + preserveAspectRatio="meet"。
 */
async function resolveImages(content: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const re = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;

  for (let m = re.exec(content); m; m = re.exec(content)) {
    const src = m[1];
    if (!src || out[src]) continue;
    // 与渲染层 safeImageSrc 同口径:只允许相对路径与 https。
    if (!src.startsWith("/") && !/^https:\/\//i.test(src)) continue;
    try {
      const res = await fetch(src);
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size > 8 * 1024 * 1024) continue; // 太大的图不塞进分享图
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      out[src] = dataUrl;
    } catch {
      /* 跨域 / 网络失败:降级成说明文字,不阻塞整张分享图 */
    }
  }
  return out;
}

/**
 * 把一条 memo 渲染成 PNG。
 * 必须在浏览器里调用(需要 canvas / Image / computed style)。
 */
export async function shareNoteImage(note: ShareNoteInput): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("shareNoteImage 只能在浏览器里调用");
  }
  // 系统字体就绪后再量,避免断行按 fallback 字体算、渲染却换字体
  await document.fonts?.ready?.catch(() => undefined);

  const tokens = resolveShareTokens();
  const images = await resolveImages(note.content ?? "");
  const rendered = renderShareSvg(note, tokens, images);
  return rasteriseShare(rendered);
}

/** 只拿 SVG(调试 / 矢量导出用)。 */
export function shareNoteSvg(note: ShareNoteInput): RenderedShare {
  if (typeof document === "undefined") throw new Error("shareNoteSvg 只能在浏览器里调用");
  return renderShareSvg(note, resolveShareTokens());
}

/** 触发浏览器下载。 */
export function downloadShareImage(blob: Blob, filename = "note.png"): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".png") ? filename : `${filename}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 给浏览器一点时间开始下载再释放
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
