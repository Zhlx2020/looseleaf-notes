/**
 * 分享图的正文解析 —— 一个**只读、只渲染**的极简解析器。
 *
 * 边界说明(这是刻意的取舍,不是偷懒):
 * - 笔记页的 Markdown 渲染属于 Phase 3(`src/lib/markdown/**`),本轮不碰也不依赖。
 * - 分享图只需要把一条 memo 的正文画成一张图,所以这里只认:
 *   段落 / 标题 / 列表 / 代码块,以及四种批注 span 与删除线。
 * - 所有 HTML 标签都在这里被吃成纯文本 + 样式,最终输出的是 SVG `<text>`,
 *   不存在把用户 HTML 注入 DOM 的路径,因此天然免疫 XSS。
 */

export type AnnotKind = "highlight" | "circle" | "underline" | "scribble";

export interface InlineStyle {
  annot?: AnnotKind;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  /** 正文内联 `#标签`:屏幕上渲染成 ll-link 蓝色下划线链接(Phase 20 任务 2/3)。 */
  link?: boolean;
}

export interface InlineRun {
  text: string;
  style: InlineStyle;
}

export type BlockKind = "heading" | "paragraph" | "list" | "code" | "image" | "hr";

export interface Block {
  kind: BlockKind;
  /** 标题层级 1-6(仅 heading)。 */
  level?: number;
  /** 列表项前缀(仅 list)。 */
  marker?: string;
  /** 有序列表(屏幕上是手绘对勾;无序是手绘圆点)。 */
  ordered?: boolean;
  /** 图片地址 / 说明(仅 image)。 */
  src?: string;
  alt?: string;
  /** 围栏语言(仅 code,如 ts / bash)。 */
  language?: string;
  /** 引用块(屏幕用 Quote 组件:铅笔色文字 + 手绘引号)。 */
  quote?: boolean;
  runs: InlineRun[];
}

const ANNOTS = new Set<string>(["highlight", "circle", "underline", "scribble"]);

function annotFromAttrs(attrs: string): AnnotKind | undefined {
  const m = /data-annot\s*=\s*["']([^"']+)["']/i.exec(attrs);
  if (!m) return undefined;
  const v = m[1].trim().toLowerCase();
  return ANNOTS.has(v) ? (v as AnnotKind) : undefined;
}

/** 一个 HTML 标签对解析结果的影响。返回 null 表示"不改变样式"。 */
function styleForTag(name: string, attrs: string): InlineStyle | null {
  switch (name) {
    case "span": {
      const annot = annotFromAttrs(attrs);
      return annot ? { annot } : null;
    }
    case "mark":
      return { annot: "highlight" };
    case "u":
      return { annot: "underline" };
    case "s":
    case "del":
    case "strike":
      return { strike: true };
    case "strong":
    case "b":
      return { bold: true };
    case "em":
    case "i":
      return { italic: true };
    case "code":
      return { code: true };
    default:
      return null;
  }
}

interface Segment {
  text: string;
  style: InlineStyle;
}

/**
 * 把一段内联 HTML 拆成「纯文本 + 样式」的段。
 * 未在白名单里的标签被丢弃,只保留其中的文字 —— 这与 Phase 3 的 sanitize 目标一致,
 * 只是这里是"渲染成 SVG",连标签都不需要保留。
 */
function htmlSegments(raw: string): Segment[] {
  const out: Segment[] = [];
  const stack: Array<{ name: string; style: InlineStyle }> = [{ name: "#root", style: {} }];
  let buf = "";
  let i = 0;

  const cur = () => stack[stack.length - 1].style;
  const flush = () => {
    if (buf) {
      out.push({ text: buf, style: { ...cur() } });
      buf = "";
    }
  };

  while (i < raw.length) {
    const ch = raw[i];
    if (ch !== "<") {
      buf += ch;
      i += 1;
      continue;
    }
    const m = /^<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/.exec(raw.slice(i));
    if (!m) {
      // 不是合法标签,按普通字符处理
      buf += ch;
      i += 1;
      continue;
    }
    flush();
    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const attrs = m[3] ?? "";
    const selfClosing = m[4] === "/";

    if (name === "br") {
      out.push({ text: "\n", style: { ...cur() } });
    } else if (closing) {
      // 弹到匹配的同名标签;找不到就忽略(容错,不破坏已开样式)
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
    } else if (!selfClosing) {
      const patch = styleForTag(name, attrs);
      stack.push({ name, style: patch ? { ...cur(), ...patch } : cur() });
    }
    i += m[0].length;
  }
  flush();
  return out;
}

const MD_PAIR = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;

/**
 * 在纯文本段里再解析 `**粗体**` / `` `代码` `` / `[链接](url)`。
 * 链接只保留文字并打 `link` 样式(屏幕上就是 ll-link 蓝色下划线),
 * 与正文内联标签的渲染路径一致。
 */
function markdownRuns(seg: Segment): InlineRun[] {
  const out: InlineRun[] = [];
  let last = 0;
  MD_PAIR.lastIndex = 0;
  for (let m = MD_PAIR.exec(seg.text); m; m = MD_PAIR.exec(seg.text)) {
    if (m.index > last) out.push({ text: seg.text.slice(last, m.index), style: seg.style });
    if (m[1] !== undefined) out.push({ text: m[1], style: { ...seg.style, bold: true } });
    else if (m[2] !== undefined) out.push({ text: m[2], style: { ...seg.style, code: true } });
    else if (m[3] !== undefined) out.push({ text: m[3], style: { ...seg.style, link: true } });
    last = m.index + m[0].length;
  }
  if (last < seg.text.length) out.push({ text: seg.text.slice(last), style: seg.style });
  return out;
}

/* ---------- 内联 #标签(Phase 20 任务 2/3) ---------- */

/** 标签主体:字母 / 数字 / 下划线 / 连字符 / 斜杠(Memos 层级标签)。 */
const TAG_RE = /#([\p{L}\p{N}_/-]+)/gu;

const TAG_BOUNDARY = new Set([..." \t\r\n(（[【「『〈《\"'“‘，。、；：！？,.;:!?"]);

function isTagBoundary(prev: string): boolean {
  return TAG_BOUNDARY.has(prev) || /\s/.test(prev);
}

function trimTag(tag: string): string {
  return tag.replace(/[/-]+$/u, "");
}

/** 把含 `#标签` 的文本 run 切开,标签部分打上 `link` 样式(屏幕上就是蓝色链接)。 */
function splitTagRuns(run: InlineRun): InlineRun[] {
  // 代码里的 # 不是标签;已有链接语义的 run 也不再切。
  if (run.style.code || run.style.link) return [run];

  const out: InlineRun[] = [];
  let last = 0;
  TAG_RE.lastIndex = 0;
  for (let m = TAG_RE.exec(run.text); m; m = TAG_RE.exec(run.text)) {
    const start = m.index;
    if (start > 0 && !isTagBoundary(run.text[start - 1])) continue;
    const tag = trimTag(m[1]);
    if (!tag) continue;
    if (start > last) out.push({ text: run.text.slice(last, start), style: run.style });
    out.push({ text: `#${tag}`, style: { ...run.style, link: true } });
    last = start + m[0].length;
  }
  if (last === 0) return [run];
  if (last < run.text.length) out.push({ text: run.text.slice(last), style: run.style });
  return out;
}

/** 内联解析:HTML 段 → Markdown 段 → 标签切分 → 可渲染的 run。 */
export function parseInline(raw: string): InlineRun[] {
  const runs: InlineRun[] = [];
  for (const seg of htmlSegments(raw)) {
    for (const run of markdownRuns(seg)) runs.push(...splitTagRuns(run));
  }
  // 合并相邻同一样式的 run,减少后续布局的分片数量
  const merged: InlineRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && sameStyle(prev.style, r.style)) prev.text += r.text;
    else merged.push({ ...r, style: { ...r.style } });
  }
  return merged;
}

function sameStyle(a: InlineStyle, b: InlineStyle): boolean {
  return (
    a.annot === b.annot &&
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.code === !!b.code &&
    !!a.strike === !!b.strike &&
    !!a.link === !!b.link
  );
}

/**
 * 从正文里提取标签(用于分享图标题下的标签行,对齐详情页的 `.ll-note-tags` 行)。
 * 先剥掉围栏代码与行内代码:代码里的 `#include` 不是标签。
 * 返回 `#标签`(含井号),按出现顺序去重。
 */
export function extractTags(text: string): string[] {
  const clean = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`]*`/g, " ");
  const seen = new Set<string>();
  const out: string[] = [];
  TAG_RE.lastIndex = 0;
  for (let m = TAG_RE.exec(clean); m; m = TAG_RE.exec(clean)) {
    if (m.index > 0 && !isTagBoundary(clean[m.index - 1])) continue;
    const tag = trimTag(m[1]);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${tag}`);
  }
  return out;
}

const BLOCK_START = /^(#{1,6}\s|```|!\[|[-*+]\s|\d+[.)]\s|>\s?|(-{3,}|_{3,}|\*{3,})\s*$)/;
const IMAGE_ONLY = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)\s*$/;
const THEMATIC_BREAK = /^\s*([-*_])(?:\s*\1){2,}\s*$/;

/** 把正文切成块。 */
export function parseBlocks(body: string): Block[] {
  const lines = body.split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = /^\s*```(.*)$/.exec(line);
    if (fence) {
      const language = fence[1].trim().split(/\s+/)[0] || undefined;
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // 跳过收尾 fence
      blocks.push({ kind: "code", language, runs: [{ text: code.join("\n"), style: {} }] });
      continue;
    }

    if (THEMATIC_BREAK.test(line)) {
      blocks.push({ kind: "hr", runs: [] });
      i += 1;
      continue;
    }

    const image = IMAGE_ONLY.exec(line);
    if (image) {
      blocks.push({ kind: "image", src: image[2], alt: image[1] || undefined, runs: [] });
      i += 1;
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, runs: parseInline(heading[2]) });
      i += 1;
      continue;
    }

    const item = /^([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      const ordered = /^\d/.test(item[1]);
      blocks.push({
        kind: "list",
        marker: ordered ? item[1] : "•",
        ordered,
        runs: parseInline(item[2]),
      });
      i += 1;
      continue;
    }

    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      blocks.push({ kind: "paragraph", quote: true, runs: parseInline(quote[1]) });
      i += 1;
      continue;
    }

    // 普通段落:吃到空行或下一个块起始
    const parts: string[] = [];
    while (i < lines.length && lines[i].trim() && !BLOCK_START.test(lines[i])) {
      parts.push(lines[i]);
      i += 1;
    }
    blocks.push({ kind: "paragraph", runs: parseInline(parts.join("\n")) });
  }

  return blocks;
}
