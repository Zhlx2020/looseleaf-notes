/**
 * 编辑器的 `#` 标签补全(纯文本变换,零 HTML 原则)。
 *
 * 用户在正文里敲 `#` 后继续输入,弹补全候选;选中项用 setRangeText/execCommand
 * 插入(保持原生撤销栈)。候选来自最近笔记的已有标签(服务端拉,见
 * loadTopTags 的同款统计;编辑器里由调用方传入)。
 */

/** 从光标位置反推「正在输入的标签词」。返回 null 表示不在标签输入态。 */
export function tagContext(
  text: string,
  caret: number,
): { start: number; word: string } | null {
  // 向左找最近的 # 或换行
  const left = text.lastIndexOf("#", Math.max(0, caret - 1));
  if (left < 0) return null;
  // # 到光标之间不能有空白/换行(有就是普通文本了)
  const between = text.slice(left + 1, caret);
  if (/[\s#]/.test(between)) return null;
  // # 前一个字符若是非空白(如 url 里的 #fragment),也排除 —— 标签 # 前应是行首或空白
  const prev = left > 0 ? text[left - 1] : "\n";
  if (!/[\s\n]/.test(prev)) return null;
  if (between.length > 24) return null; // 太长不是在打标签
  return { start: left + 1, word: between };
}

/** 从候选里挑出以 word 为前缀的标签(大小写不敏感),最多 max 个。 */
export function completeTags(
  candidates: string[],
  word: string,
  max = 6,
): string[] {
  const w = word.toLowerCase();
  return candidates
    .filter((t) => t.toLowerCase().startsWith(w) && t.toLowerCase() !== w)
    .slice(0, max);
}

/** 把「正在输入的词」替换成完整标签(不带 #,# 已在正文里)。 */
export function applyTagComplete(
  text: string,
  start: number,
  caret: number,
  tag: string,
): { text: string; caret: number } {
  const next = text.slice(0, start) + tag + text.slice(caret);
  return { text: next, caret: start + tag.length };
}
