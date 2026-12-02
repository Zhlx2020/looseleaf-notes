/**
 * 编辑器的纯文本工具 —— 零 HTML 原则(BRIEF-editor)。
 *
 * 所有工具栏按钮都是「插入/包裹文本」,不碰富文本:
 * - 批注:选区包裹成 `<span data-annot="…">` / `<s>`(toggle 语义)
 * - B/I:包裹 `**…**` / `*…*`
 * - 代码块 / 表格:插入围栏 / 3×3 GFM 表格骨架
 *
 * 这些函数是纯字符串变换,输入 `{ text, selStart, selEnd }`,输出新的
 * `{ text, selStart, selEnd }`(变换后的光标位置)。这样 UI 层可以配合
 * `setRangeText`(保持原生撤销栈)或 `execCommand("insertText")` 使用。
 */

export interface TextEdit {
  text: string;
  selStart: number;
  selEnd: number;
}

/** 把选中的文本包成 Markdown 强调。无选区时返回 null(调用方决定插入占位)。 */
function wrapPair(edit: TextEdit, marker: string): TextEdit {
  const { text, selStart, selEnd } = edit;
  const selected = text.slice(selStart, selEnd);
  const open = marker;
  const close = marker;
  const next = text.slice(0, selStart) + open + selected + close + text.slice(selEnd);
  return { text: next, selStart: selStart + open.length, selEnd: selStart + open.length + selected.length };
}

/** 批注包裹(highlight/circle/underline/scribble 用 span,strike 用 s)。 */
export function wrapAnnot(edit: TextEdit, kind: string): TextEdit {
  const { text, selStart, selEnd } = edit;
  const selected = text.slice(selStart, selEnd);
  if (!selected) return edit;

  const open = kind === "strike" ? "<s>" : `<span data-annot="${kind}">`;
  const close = kind === "strike" ? "</s>" : "</span>";

  // toggle 语义:选区已经被同一类型包裹,则先解包。
  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);
  if (before.endsWith(open) && after.startsWith(close)) {
    const next = text.slice(0, selStart - open.length) + selected + text.slice(selEnd + close.length);
    return {
      text: next,
      selStart: selStart - open.length,
      selEnd: selStart - open.length + selected.length,
    };
  }

  const next = text.slice(0, selStart) + open + selected + close + text.slice(selEnd);
  const cursor = selStart + open.length;
  return { text: next, selStart: cursor, selEnd: cursor + selected.length };
}

export function wrapBold(edit: TextEdit): TextEdit {
  return wrapPair(edit, "**");
}

export function wrapItalic(edit: TextEdit): TextEdit {
  return wrapPair(edit, "*");
}

/** 行首插 `## ` / `### `,循环 h2 → h3 → 取消。 */
export function toggleHeading(edit: TextEdit): TextEdit {
  const { text, selStart } = edit;
  const lineStart = text.lastIndexOf("\n", selStart - 1) + 1;
  const lineEnd = text.indexOf("\n", selStart);
  const end = lineEnd < 0 ? text.length : lineEnd;
  const line = text.slice(lineStart, end);

  const m = /^(#{2,3})\s+/.exec(line);
  if (m) {
    // 已有 h2/h3:h2 → h3,h3 → 取消
    if (m[1] === "##") {
      const next = text.slice(0, lineStart) + "### " + line.slice(3) + text.slice(end);
      return { text: next, selStart: selStart + 1, selEnd: selStart + 1 };
    }
    // h3 → 取消
    const next = text.slice(0, lineStart) + line.slice(4) + text.slice(end);
    return { text: next, selStart: selStart - 4, selEnd: selStart - 4 };
  }
  const next = text.slice(0, lineStart) + "## " + line + text.slice(end);
  return { text: next, selStart: selStart + 3, selEnd: selStart + 3 };
}

/** 每行行首插前缀(列表 / 待办 / 引用)。选区覆盖多行时逐行处理。 */
export function prefixLines(edit: TextEdit, prefix: string): TextEdit {
  const { text, selStart, selEnd } = edit;
  const lineStart = text.lastIndexOf("\n", selStart - 1) + 1;
  const lineEnd = text.indexOf("\n", selEnd);
  const end = lineEnd < 0 ? text.length : lineEnd;
  const block = text.slice(lineStart, end);
  const lines = block.split("\n");
  const prefixed = lines.map((l) => prefix + l).join("\n");
  const next = text.slice(0, lineStart) + prefixed + text.slice(end);
  const delta = prefixed.length - block.length;
  return { text: next, selStart: selStart, selEnd: selEnd + delta };
}

/** 插入代码块围栏；选区则围起来，无选区则插空围栏 + 光标居中。 */
export function insertCodeBlock(edit: TextEdit, language = ""): TextEdit {
  const { text, selStart, selEnd } = edit;
  const selected = text.slice(selStart, selEnd);
  // 围栏是独立段落，前后各留一个空行；不堆积已有的段落空行。
  const before = text.slice(0, selStart).replace(/\n*$/, "");
  const after = text.slice(selEnd).replace(/^\n*/, "");
  const prefix = before ? `${before}\n\n` : "";
  const suffix = after ? `\n\n${after}` : "";
  const fence = "```";
  const open = fence + language + "\n";
  const close = "\n" + fence;
  const block = selected ? open + selected + close : open + "\n" + fence;
  const next = prefix + block + suffix;
  const cursor = prefix.length + open.length;
  return {
    text: next,
    selStart: cursor,
    selEnd: selected ? cursor + selected.length : cursor,
  };
}

/** 4 行对话骨架(我 / Ta 各两行);尾随空格是给用户直接接着写的位置。 */
export const CHAT_SKELETON = "我: \nTa: \n我: \nTa: ";
const CHAT_FIRST_LINE = "我: ";

/**
 * 插入 ```chat 围栏(Phase 41)。
 *
 * 零 HTML:用户不写标签,只写「说话人: 内容」的普通行。骨架前后各留一个空行,
 * 与代码块一致;有选区时把选区当对话正文包起来,不再追加骨架。
 * 无选区时光标落在第一行「我: 」之后,可以直接开写。
 */
export function insertChatBlock(edit: TextEdit): TextEdit {
  const { text, selStart, selEnd } = edit;
  const selected = text.slice(selStart, selEnd).replace(/^\n+|\n+$/g, "");
  const before = text.slice(0, selStart).replace(/\n*$/, "");
  const after = text.slice(selEnd).replace(/^\n*/, "");
  const prefix = before ? `${before}\n\n` : "";
  const suffix = after ? `\n\n${after}` : "";
  const open = "```chat\n";
  const body = selected || CHAT_SKELETON;
  const block = `${open}${body}\n\`\`\``;
  const next = prefix + block + suffix;
  const cursor = prefix.length + open.length + (selected ? body.length : CHAT_FIRST_LINE.length);
  return { text: next, selStart: cursor, selEnd: cursor };
}

/** 插入 3×3 GFM 表格骨架,光标落第一格。 */
export function insertTable(edit: TextEdit): TextEdit {
  const { text, selStart, selEnd } = edit;
  const skeleton = "|  |  |  |\n|---|---|---|\n|  |  |  |\n|  |  |  |\n|  |  |  |";
  const needNewline = selStart > 0 && text[selStart - 1] !== "\n";
  const prefix = needNewline ? "\n" : "";
  const next = text.slice(0, selStart) + prefix + skeleton + text.slice(selEnd);
  const firstCell = selStart + prefix.length + 2; // 第一个 | 之后
  return { text: next, selStart: firstCell, selEnd: firstCell };
}

/* ------------------------------------------------------------------ *
 * GFM 表格的结构化解析 / 格式化 —— Phase 15
 *
 * 编辑器不再让用户手打竖线:点工具栏「表格」弹出网格编辑器,
 * 这里负责「源码里已有的表格 → 行列矩阵」与「行列矩阵 → 对齐的 GFM」。
 * 解析/格式化是纯函数,便于脚本直接断言对齐结果。
 * ------------------------------------------------------------------ */

/** 源码里定位到的一张 GFM 表格:start/end 是整块 [start, end),rows[0] 为表头。 */
export interface FoundTable {
  start: number;
  end: number;
  rows: string[][];
}

/** 表格行:首尾都有竖线(我们生成的与 Memos 里既有的表格都是这种写法)。 */
function isTableLine(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line);
}

/** 拆一行单元格,支持 `\|` 转义。 */
function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && s[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (ch === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** GFM 分隔行:每格形如 `---` / `:--` / `--:` / `:-:`(至少 3 个短横)。 */
function isDelimiterRow(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

/**
 * 找 `offset` 所在的 GFM 表格。
 *
 * 只在光标行的上一行/下一行连续都是表格行时扩张,并要求第二行是分隔行;
 * 光标不在表格内返回 null(调用方据此走「新建骨架」)。
 */
export function findGfmTable(text: string, offset: number): FoundTable | null {
  const at = Math.max(0, Math.min(text.length, offset));
  const lineStart = text.lastIndexOf("\n", at - 1) + 1;
  let lineEnd = text.indexOf("\n", at);
  if (lineEnd < 0) lineEnd = text.length;
  if (!isTableLine(text.slice(lineStart, lineEnd))) return null;

  let start = lineStart;
  while (start > 0) {
    const prevEnd = start - 1;
    const prevStart = text.lastIndexOf("\n", prevEnd - 1) + 1;
    if (!isTableLine(text.slice(prevStart, prevEnd))) break;
    start = prevStart;
  }

  let end = lineEnd;
  while (end < text.length) {
    const nextStart = end + 1;
    let nextEnd = text.indexOf("\n", nextStart);
    if (nextEnd < 0) nextEnd = text.length;
    if (!isTableLine(text.slice(nextStart, nextEnd))) break;
    end = nextEnd;
  }

  const lines = text.slice(start, end).split("\n");
  if (lines.length < 2 || !isDelimiterRow(lines[1])) return null;
  return {
    start,
    end,
    rows: [splitTableRow(lines[0]), ...lines.slice(2).map(splitTableRow)],
  };
}

/** 一个码点的显示宽度:CJK / 全角 / emoji 记 2,其余记 1。 */
function charWidth(codePoint: number): number {
  if (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe4f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1f300 && codePoint <= 0x1faff)
  ) {
    return 2;
  }
  return 1;
}

function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += charWidth(ch.codePointAt(0) ?? 0);
  return width;
}

/** 单元格内容归一:单行 + 转义竖线。 */
function normalizeCell(value: string): string {
  return value.replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
}

/** 生成列宽对齐的 GFM 表格文本。rows[0] 为表头;列数以最多的行为准。 */
export function formatGfmTable(rows: string[][]): string {
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const normalized = rows.map((r) => Array.from({ length: cols }, (_, i) => normalizeCell(r[i] ?? "")));
  const widths = Array.from({ length: cols }, (_, c) =>
    Math.max(3, ...normalized.map((r) => displayWidth(r[c]))),
  );
  const renderRow = (cells: string[]) =>
    `| ${cells.map((cell, i) => cell + " ".repeat(widths[i] - displayWidth(cell))).join(" | ")} |`;
  const delimiter = `| ${widths.map((w) => "-".repeat(w)).join(" | ")} |`;
  const [header, ...body] = normalized;
  return [renderRow(header), delimiter, ...body.map(renderRow)].join("\n");
}

/** 新建表格的初始行列(含表头行)。 */
export function defaultTableRows(rowCount = 3, colCount = 3): string[][] {
  return Array.from({ length: Math.max(1, rowCount) }, () => Array.from({ length: Math.max(1, colCount) }, () => ""));
}

/**
 * 用行列矩阵替换源码 [start, end) 区间的表格(空区间即插入)。
 * 表格前后规范化为独立段落(各一个空行),光标落在表格末尾。
 */
export function replaceGfmTable(edit: TextEdit, start: number, end: number, rows: string[][]): TextEdit {
  const block = formatGfmTable(rows);
  const before = edit.text.slice(0, start).replace(/\n+$/, "");
  const after = edit.text.slice(end).replace(/^\n+/, "");
  const prefix = before ? `${before}\n\n` : "";
  const suffix = after ? `\n\n${after}` : "";
  const next = prefix + block + suffix;
  const caret = prefix.length + block.length;
  return { text: next, selStart: caret, selEnd: caret };
}

/** 插入分隔线 `---`。 */
export function insertRule(edit: TextEdit): TextEdit {
  const { text, selStart, selEnd } = edit;
  const rule = "\n\n---\n\n";
  const next = text.slice(0, selStart) + rule + text.slice(selEnd);
  const cursor = selStart + rule.length;
  return { text: next, selStart: cursor, selEnd: cursor };
}

/** 插入标签 `#`(已有标签补全弹层不在本模块范围,只插符号)。 */
export function insertTag(edit: TextEdit): TextEdit {
  const { text, selStart, selEnd } = edit;
  const next = text.slice(0, selStart) + "#" + text.slice(selEnd);
  return { text: next, selStart: selStart + 1, selEnd: selStart + 1 };
}

/** 光标处插入任意文本(插图用:插入 `![名](url)`)。 */
export function insertText(edit: TextEdit, snippet: string): TextEdit {
  const { text, selStart, selEnd } = edit;
  const next = text.slice(0, selStart) + snippet + text.slice(selEnd);
  const cursor = selStart + snippet.length;
  return { text: next, selStart: cursor, selEnd: cursor };
}

/** 清除本篇所有批注(极端兜底):剥掉 span[data-annot] 与 s 标签,保留内容。 */
export function clearAnnots(text: string): string {
  return text
    .replace(/<span data-annot="[^"]*">([\s\S]*?)<\/span>/g, "$1")
    .replace(/<s>([\s\S]*?)<\/s>/g, "$1");
}
