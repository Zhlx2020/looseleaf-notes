/**
 * 从正文推导标题与摘要。
 *
 * Memos 的 property.title 永远是空字符串(实测,见 docs/spike-findings.md §2.3),
 * 所以前端必须自己推导:
 * 1) 首个 `# 标题` 标记
 * 2) 首个非空、非围栏、剥完内联 HTML 后仍有内容的行
 * 3) 都没有 -> "无标题"
 *
 * 摘要要跳过被当作标题的那一行 —— 否则无标题标记的笔记会把同一句显示两遍。
 * 批注以内联 HTML 存在正文里(CLAUDE.md §5.2),标题与摘要输出前必须剥掉
 * 这些标签,否则时间线卡片会露出 `<span data-annot>` 原文(Phase 6 修)。
 *
 * 标题与摘要都属于正文层 —— 不套任何手绘字体。
 */

/** 一条笔记拆出来的标题与摘要。 */
export interface NoteHead {
  title: string;
  summary: string;
}

const HEADING = /^#{1,6}\s+(.+)$/;
const FENCE = /^(```|~~~)/;
const FENCE_OPEN = /^(```|~~~)\s*([A-Za-z0-9_+.-]*)\s*$/;
const CHAT_FENCE = /^(```|~~~)\s*chat\b/i;
const INLINE_TAG = /<[^>]+>/g;
/** 对话行的 `说话人: 内容`(与 chat-view 的解析保持一致)。 */
const SPEAKER = /^([^\s:：]{1,24})\s*[:：]\s*(.*)$/;

/** 剥内联 HTML 标签(批注 span、<s> 等),只留文字。 */
function stripTags(line: string): string {
  return line.replace(INLINE_TAG, "");
}

/** ```chat 围栏里的一行 -> 消息正文;普通行原样返回。 */
function chatLineText(line: string): string {
  const hit = SPEAKER.exec(line);
  if (!hit || hit[2].startsWith("//")) return line;
  return hit[2].trim();
}

/**
 * 拆出参与标题 / 摘要推导的行。
 *
 * - 围栏标记行不参与(原有行为);
 * - **```chat 围栏**的正文去掉「说话人:」前缀,空消息行丢弃 —— 时间线
 *   摘要里不会出现 `我: …` 或任何 ```chat 语法(Phase 41);
 * - 普通代码围栏保持原样(Phase 6 定版:代码块首行可以当标题)。
 */
function headLines(content: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let chat = false;
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (fence) {
      if (trimmed.startsWith(fence) && trimmed.slice(fence.length).trim() === "") {
        fence = null;
        chat = false;
        continue;
      }
      if (chat) {
        const text = chatLineText(trimmed);
        if (text) out.push(text);
      } else {
        out.push(line);
      }
      continue;
    }
    const open = FENCE_OPEN.exec(trimmed);
    if (open) {
      fence = open[1];
      chat = open[2].toLowerCase() === "chat";
      continue;
    }
    out.push(line);
  }
  return out;
}

/**
 * 拆正文:第一行可用内容当标题(去掉 `#` 标记与内联 HTML),其余当摘要。
 *
 * 「可用」的判定顺序:先判 heading(`# ` 前缀,在剥标签之前),
 * 再剥内联 HTML,剥完为空的行(纯批注包裹行)不算候选。
 * 围栏标记行(``` / ~~~)永远跳过 —— 代码块的 ``` 不能当标题,也不进摘要。
 */
export function splitNote(content: string, maxLen = 80): NoteHead {
  const lines = headLines(content);

  let titleIndex = -1;
  let title = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (FENCE.test(line)) continue;
    const heading = HEADING.exec(line);
    const text = stripTags(heading ? heading[1] : line).trim();
    if (!text) continue;
    title = text;
    titleIndex = i;
    break;
  }

  if (titleIndex === -1) {
    return { title: "无标题", summary: "" };
  }

  const body = lines
    .filter((line, i) => {
      if (i === titleIndex) return false;
      const t = line.trim();
      if (!t) return false;
      if (FENCE.test(t)) return false;
      return !HEADING.test(t);
    })
    .join(" ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(INLINE_TAG, " ")
    .replace(/[*_`~>#-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const summary = body.length <= maxLen ? body : `${body.slice(0, maxLen)}…`;
  return { title, summary };
}

/** 去掉被当作标题的那一行,返回剩下的正文(用于单条页占位渲染,避免标题显示两遍)。 */
export function stripTitleLine(content: string): string {
  const lines = content.split("\n");
  // 首个非空行就是 ```chat 围栏时没有可剥的标题行:保留整块,否则开围栏被
  // 剥掉后对话会退化成普通段落(Phase 41)。标题仍由 splitNote 从首条消息推导。
  const first = lines.findIndex((line) => line.trim().length > 0);
  if (first >= 0 && CHAT_FENCE.test(lines[first].trim())) {
    return lines.slice(first).join("\n");
  }
  let skipped = false;
  return lines
    .filter((line) => {
      if (skipped) return true;
      if (!line.trim()) return false;
      skipped = true;
      return false;
    })
    .join("\n")
    .replace(/^\n+/, "");
}

/** 标题。 */
export function deriveTitle(content: string): string {
  return splitNote(content).title;
}

/** 摘要。 */
export function deriveSummary(content: string, maxLen = 80): string {
  return splitNote(content, maxLen).summary;
}
