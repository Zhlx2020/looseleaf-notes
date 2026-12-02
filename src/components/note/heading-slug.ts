/**
 * 标题 slug —— 侧边索引(On this page)与正文标题共用的一套 id 规则。
 *
 * 服务端从 Markdown 源码提取 H2/H3 列表,渲染端给正文 h2/h3 加同样的 id,
 * 两边必须用同一个函数,点击侧边索引才能平滑滚动到对应标题。
 *
 * 中文标题不能直接做 URL slug(encode 后一长串),用文本的稳定 hash 当锚点,
 * 短且不随顺序变化。
 */

/** 标题文本 -> 稳定 id。 */
export function headingId(text: string): string {
  const key = text.replace(/\s+/g, " ").trim();
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) | 0;
  }
  return `toc-${Math.abs(h).toString(36)}`;
}

/** 从 hast 标题节点递归提取纯文本(渲染端加 id 用)。 */
export function textOfHast(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; value?: string; children?: unknown[] };
  if (n.type === "text") return String(n.value ?? "");
  let out = "";
  for (const child of n.children ?? []) out += textOfHast(child);
  return out;
}

export interface TocHeading {
  /** 锚点 id(与正文 h2/h3 的 id 一致)。 */
  id: string;
  text: string;
  /** 2 或 3。 */
  level: number;
}

/** 去掉 Markdown 源码行里的行内标记,得到与渲染端一致的纯文本。 */
function stripInline(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "") // 行内 HTML(批注 span 等)
    .replace(/[*_`~]/g, "") // Markdown 强调标记
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // 链接 [文本](url)
    .trim();
}

/**
 * 从 Markdown 源码提取 H2/H3 标题列表(服务端用,SSR 阶段就有内容)。
 * 顺序与正文一致;与渲染端 `textOfHast` 提取出的纯文本应对应。
 */
export function extractHeadings(markdown: string): TocHeading[] {
  const out: TocHeading[] = [];
  for (const line of markdown.split("\n")) {
    const m = /^(#{2,3})\s+(.+)$/.exec(line);
    if (!m) continue;
    const level = m[1].length;
    const text = stripInline(m[2]);
    if (!text) continue;
    out.push({ id: headingId(text), text, level });
  }
  return out;
}
