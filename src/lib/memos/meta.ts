import type { MemoMeta } from "./types";

/**
 * 手绘元数据以 HTML 注释编码在正文首行。
 * 选它的原因见 docs/spike-findings.md §2.2:三种方案存储层都能无损往返,
 * 但只有 HTML 注释不会污染 Memos 生成的 snippet,且在 Markdown 渲染时天然不可见。
 */
const META_PATTERN = /^<!--ll:([\s\S]*?)-->\n?/;

export function decodeMeta(content: string): { meta: MemoMeta; body: string } {
  const match = META_PATTERN.exec(content);
  if (!match) return { meta: {}, body: content };
  try {
    const parsed = JSON.parse(match[1]) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { meta: {}, body: content };
    }
    return { meta: parsed as MemoMeta, body: content.slice(match[0].length) };
  } catch {
    return { meta: {}, body: content };
  }
}

export function encodeMeta(meta: MemoMeta, body: string): string {
  if (!meta || Object.keys(meta).length === 0) return body;
  return `<!--ll:${JSON.stringify(meta)}-->\n${body}`;
}
