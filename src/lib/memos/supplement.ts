/**
 * 搜索的本地补充检索(Phase 21)。
 *
 * 问题(CLAUDE.md §6.1):Memos 的 CEL `content.contains('词')` 匹配的是**带批注标签的源码**,
 * 词一旦横跨批注边界(如圈注把「天气」框住、之后紧跟「很好」,搜「天气很好」)就静默搜不到。
 * 用户感知是「笔记丢了」,这是终审会认定的最易踩静默失败。
 *
 * 做法:把正文里的 HTML 标签与批注壳剥掉,得到渲染后的纯文本,再做 case-folded 子串匹配。
 * 只在**服务端结果不足**时作为补充路径执行(见 workspace.ts),不拖慢正常搜索。
 *
 * 注意:剥标签时**不能插入空格** —— 插入空格会把「天气」和「很好」重新隔开,
 * 跨批注边界依然匹配不到。只有摘要截取时才对空白做折叠。
 */

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const HTML_TAG = /<[^>]*>/g;

const ENTITY: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&nbsp;": " ",
};

/** 正文源码 -> 渲染后的纯文本(剥注释、剥标签、解码常见实体、折叠空白)。 */
export function toPlainText(content: string): string {
  return content
    .replace(HTML_COMMENT, "")
    .replace(HTML_TAG, "")
    .replace(/&(?:amp|lt|gt|quot|#39|#x27|nbsp);/g, (m) => ENTITY[m] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}

export interface LocalSearchHit {
  /** 剥标签后的纯文本是否命中(所有词都出现)。 */
  matched: boolean;
  /** 原始源码(带标签)是否已经命中 —— true 说明服务端 CEL 也能搜到,不该进补充结果。 */
  rawMatched: boolean;
  /** 命中处的摘要片段(纯文本,可交给 HighlightMatches 高亮);未命中为空串。 */
  snippet: string;
}

/**
 * 在一条笔记正文上做本地检索。
 *
 * 多词按空白拆分,**全部出现**才算命中 —— 与服务端 `contains(a) && contains(b)` 的 AND 语义一致。
 * `rawMatched` 用剥离元数据后的原始源码判断,用来排除服务端已经能搜到的笔记,
 * 避免补充结果与任意一页的服务端结果重复。
 */
export function searchNoteText(content: string, query: string, maxLen = 96): LocalSearchHit {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { matched: false, rawMatched: false, snippet: "" };

  const folded = content.toLowerCase();
  const rawMatched = words.every((word) => folded.includes(word.toLowerCase()));

  const plain = toPlainText(content);
  const foldedPlain = plain.toLowerCase();
  const matched = words.every((word) => foldedPlain.includes(word.toLowerCase()));
  if (!matched) return { matched: false, rawMatched, snippet: "" };

  return { matched, rawMatched, snippet: makeSnippet(plain, foldedPlain, words, maxLen) };
}

/**
 * 截取命中处附近的一段纯文本。
 * 从最早出现的词开始,向前后各留一点上下文;超出部分加省略号。
 */
function makeSnippet(plain: string, foldedPlain: string, words: string[], maxLen: number): string {
  let hit = -1;
  for (const word of words) {
    const i = foldedPlain.indexOf(word.toLowerCase());
    if (i >= 0 && (hit < 0 || i < hit)) hit = i;
  }
  if (hit < 0) return "";
  if (plain.length <= maxLen) return plain;

  const lead = Math.min(24, Math.floor(maxLen / 3));
  let start = Math.max(0, hit - lead);
  let end = Math.min(plain.length, start + maxLen);
  if (end - start < maxLen) start = Math.max(0, end - maxLen);

  // 不要在代理对中间切开(emoji 等增补平面字符)。
  if (start > 0 && isHighSurrogate(plain.charCodeAt(start - 1))) start -= 1;
  if (end < plain.length && isHighSurrogate(plain.charCodeAt(end - 1))) end += 1;

  return `${start > 0 ? "…" : ""}${plain.slice(start, end)}${end < plain.length ? "…" : ""}`;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}
