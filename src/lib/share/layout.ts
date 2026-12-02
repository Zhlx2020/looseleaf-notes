/**
 * 分享图的文本排版 —— 自己量、自己断行。
 *
 * 为什么不用 DOM 测量:
 * 分享图要把正文和批注一起画进**一个 SVG**,而 SVG 没有自动换行。
 * 如果依赖 DOM 的 getClientRects,就得先在页面里挂一份不可见副本,既慢又会闪;
 * 而且批注笔迹要按"每一行的矩形"生成,自己排版才能直接拿到这些矩形。
 *
 * 断行规则:
 * - 中日韩字符之间可断
 * - 拉丁文按空格断
 * - 行首不出现收尾标点(。，、;:!?)」』】),放不下就让它悬挂
 *
 * 排版数字对齐屏幕 NoteContent(Phase 20 任务 3,以屏幕为准):
 * - 正文 1.02rem / 1.85,标题 2.35rem / 1.15 / 700 / ink-you,
 *   h2 1.6rem、h3 1.3rem、h4-h6 1.02rem,小标题 600 / 1.7;
 * - 段落 / 列表 / 标题 / 代码块之间的间距按 note.css 的 em 值折算成 px。
 */

import type { InlineRun, InlineStyle } from "./parse";

export interface FontSpec {
  family: string;
  size: number;
  weight: number;
  italic?: boolean;
}

export interface FontRatios {
  asc: number;
  desc: number;
  xh: number;
  cap: number;
  pdesc: number;
}

const GUESS_RATIOS: FontRatios = { asc: 1.06, desc: 0.53, xh: 0.52, cap: 0.74, pdesc: 0.22 };

export interface LaidAtom {
  text: string;
  /** 行内绝对 x(相对内容区左边界)。 */
  x: number;
  width: number;
  font: FontSpec;
  style: InlineStyle;
  /** 用来把跨行的同一批注归组。 */
  runId: string;
}

export type BlockType = "heading" | "paragraph" | "list" | "code" | "image" | "hr";

export interface LaidLine {
  /** 行框顶(绝对 y)。 */
  top: number;
  height: number;
  /** 文本基线(绝对 y)。 */
  baseline: number;
  atoms: LaidAtom[];
  kind: Exclude<BlockType, "image" | "hr">;
}

export interface LaidBlock {
  kind: BlockType;
  top: number;
  height: number;
  /** 本块主字号(标题间距折算用)。 */
  size: number;
  lines: LaidLine[];
  /** 列表项前缀(绘制在 lines 左侧的 gutter 里)。 */
  marker?: string;
  /** 有序列表(屏幕上是手绘对勾,无序是手绘圆点)。 */
  ordered?: boolean;
  /** 图片地址 / 说明(仅 image)。 */
  src?: string;
  alt?: string;
  /** 围栏语言(仅 code)。 */
  language?: string;
  /** 引用块。 */
  quote?: boolean;
}

export interface LayoutOptions {
  /** 内容区宽度(不含页边)。 */
  width: number;
  fontStack: string;
  monoStack: string;
  /** 正文尺寸。 */
  bodySize: number;
  /** 行高倍数(风格宪法 §3.1:正文行高 ≥ 1.7)。 */
  lineHeight: number;
  /** 标题尺寸(未在 headingSizes 里指定层级时的兜底)。 */
  headingSize: number;
  /** 按层级指定标题尺寸:h1 24 / h2 25.6 / h3 20.8 / h4-h6 16.32(屏幕 note.css)。 */
  headingSizes?: Partial<Record<number, number>>;
  /** 标题行高(屏幕 h1-h6 是 1.7;分享图大标题单独传 1.15)。 */
  headingLineHeight?: number;
  /** 标题字重(屏幕 h2-h6 = 600;分享图主标题 = 700)。 */
  headingWeight?: number;
  /** 列表项左侧缩进。 */
  listIndent: number;
  /** 正文图片框高度(屏幕约 28rem = 448px)。 */
  imageHeight?: number;
  /** 代码块字号 / 行高 / 内边距(屏幕 13.5px / 1.7 / px-4 pt-3 pb-4 + 头行)。 */
  codeSize?: number;
  codeLineHeight?: number;
  codePadX?: number;
  codePadTop?: number;
  codePadBottom?: number;
}

export interface LayoutResult {
  blocks: LaidBlock[];
  height: number;
  ratios: FontRatios;
}

/* ---------- 测量 ---------- */

let measureCtx: CanvasRenderingContext2D | null | undefined;

function context(): CanvasRenderingContext2D | null {
  if (measureCtx !== undefined) return measureCtx;
  measureCtx = null;
  try {
    if (typeof document === "undefined") return measureCtx;
    measureCtx = document.createElement("canvas").getContext("2d");
  } catch {
    measureCtx = null;
  }
  return measureCtx;
}

const widthCache = new Map<string, number>();

function fontKey(f: FontSpec): string {
  return `${f.italic ? "italic " : ""}${f.weight} ${f.size}px ${f.family}`;
}

export function measureText(text: string, font: FontSpec): number {
  if (!text) return 0;
  const key = `${fontKey(font)}|${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  const ctx = context();
  let w: number;
  if (!ctx) {
    // 无 canvas 时的粗略兜底:CJK 按 1em,拉丁按 0.55em
    w = [...text].reduce((acc, ch) => acc + (isCJK(ch) ? font.size : font.size * 0.55), 0);
  } else {
    ctx.font = fontKey(font);
    w = ctx.measureText(text).width;
  }
  widthCache.set(key, w);
  return w;
}

const ratioCache = new Map<string, FontRatios>();

/** 从 canvas 量出字体度量比例(与 use-mark-ink 的 fontRatios 同思路)。 */
export function fontRatios(font: FontSpec): FontRatios {
  const key = fontKey(font);
  const hit = ratioCache.get(key);
  if (hit) return hit;
  const ctx = context();
  let r = GUESS_RATIOS;
  if (ctx) {
    try {
      ctx.font = `${font.weight} 100px ${font.family}`;
      const m = ctx.measureText("x");
      const cap = ctx.measureText("H").actualBoundingBoxAscent / 100;
      const pd = ctx.measureText("p").actualBoundingBoxDescent / 100;
      r = {
        asc: m.fontBoundingBoxAscent / 100 || GUESS_RATIOS.asc,
        desc: m.fontBoundingBoxDescent / 100 || GUESS_RATIOS.desc,
        xh: m.actualBoundingBoxAscent / 100 || GUESS_RATIOS.xh,
        cap: cap || GUESS_RATIOS.cap,
        pdesc: pd || GUESS_RATIOS.pdesc,
      };
    } catch {
      r = GUESS_RATIOS;
    }
  }
  ratioCache.set(key, r);
  return r;
}

/* ---------- 断行 ---------- */

const CJK_RE = /[⺀-鿿豈-﫿︰-﹏　-〿＀-￯]/;
const NO_LINE_START = new Set([..."。，、;:!?)]}」』】〉》,.;:!?%)]}"]);
const NO_LINE_END = new Set([..."([{「『【〈《"]);
const isCJK = (ch: string): boolean => CJK_RE.test(ch);

interface Atom {
  text: string;
  style: InlineStyle;
  runId: string;
}

/** 把 run 切成可断行的最小单位。 */
function atomize(runs: InlineRun[], runIds: string[]): Atom[] {
  const out: Atom[] = [];
  runs.forEach((run, i) => {
    const runId = runIds[i];
    const text = run.text;
    let buf = "";
    const flush = () => {
      if (buf) {
        out.push({ text: buf, style: run.style, runId });
        buf = "";
      }
    };
    for (const ch of text) {
      if (ch === "\n") {
        flush();
        out.push({ text: "\n", style: run.style, runId });
        continue;
      }
      if (isCJK(ch)) {
        flush();
        out.push({ text: ch, style: run.style, runId });
      } else if (ch === " ") {
        buf += ch;
        flush();
      } else {
        buf += ch;
      }
    }
    flush();
  });
  return out;
}

interface PendingLine {
  atoms: LaidAtom[];
  width: number;
}

function fontFor(
  style: InlineStyle,
  opts: LayoutOptions,
  base: number,
  mono = false,
  baseWeight = 400,
): FontSpec {
  return {
    family: mono || style.code ? opts.monoStack : opts.fontStack,
    size: style.code ? base - 1 : base,
    // 屏幕 `.ll-note-prose strong` 是 600(不是 700);标题字重由 baseWeight 给。
    weight: style.bold ? 600 : baseWeight,
    italic: style.italic,
  };
}

/**
 * 把一组块排成行。
 * @param blocks parseBlocks 的输出
 */
export function layoutBlocks(
  blocks: Array<{
    kind: LaidBlock["kind"];
    level?: number;
    marker?: string;
    ordered?: boolean;
    src?: string;
    alt?: string;
    language?: string;
    quote?: boolean;
    runs: InlineRun[];
  }>,
  opts: LayoutOptions,
): LayoutResult {
  const bodyFont = fontFor({}, opts, opts.bodySize);
  const ratios = fontRatios(bodyFont);

  const laid: LaidBlock[] = [];
  let y = 0;

  blocks.forEach((block, bi) => {
    // 图片 / 分割线不产文本行,只占一块高度(位置由渲染层画)。
    if (block.kind === "image" || block.kind === "hr") {
      const isImage = block.kind === "image";
      y += laid.length === 0 ? 0 : isImage ? 24 : Math.round(opts.bodySize * 1.6);
      const height = isImage ? (opts.imageHeight ?? 448) + (block.alt ? 34 : 0) : 20;
      laid.push({
        kind: block.kind,
        top: y,
        height,
        size: opts.bodySize,
        lines: [],
        src: block.src,
        alt: block.alt,
      });
      y += height;
      return;
    }

    const isHeading = block.kind === "heading";
    const isCode = block.kind === "code";
    const size = isHeading
      ? (opts.headingSizes?.[block.level ?? 1] ?? opts.headingSize)
      : isCode
        ? (opts.codeSize ?? opts.bodySize - 2)
        : opts.bodySize;

    // 块间间距按屏幕 note.css 的 em 值折算(margin-collapse 取较大者)。
    const last = laid[laid.length - 1];
    const currentTop = isHeading
      ? Math.round(size * 1.7)
      : isCode
        ? Math.round(opts.bodySize * 1.1)
        : block.kind === "list"
          ? Math.round(opts.bodySize * 0.9)
          : last?.kind === "heading"
            ? 0
            : Math.round(opts.bodySize * 1.05);
    const prevBottom = last?.kind === "heading" ? Math.round(last.size * 0.55) : 0;
    const gapBefore = laid.length === 0 ? 0 : Math.max(currentTop, prevBottom);
    y += gapBefore;

    const indent = isCode
      ? (opts.codePadX ?? 16)
      : block.quote
        ? 40 // 屏幕 QuoteText size="sm" 的 ps-10
        : block.kind === "list"
          ? opts.listIndent
          : 0;
    const maxWidth =
      opts.width - indent - (isCode ? (opts.codePadX ?? 16) : block.quote ? 32 : 0);
    const lh = Math.round(
      size *
        (isHeading
          ? (opts.headingLineHeight ?? opts.lineHeight)
          : isCode
            ? (opts.codeLineHeight ?? 1.7)
            : opts.lineHeight),
    );
    // 代码块背景从 blockTop 开始,先让出头部行,再排代码。
    const blockTop = y;
    if (isCode) y += opts.codePadTop ?? 34;

    const atoms = atomize(block.runs, block.runs.map((_, ri) => `${bi}:${ri}`));
    const lines: LaidLine[] = [];
    let cur: PendingLine = { atoms: [], width: 0 };

    const pushLine = () => {
      if (!cur.atoms.length) return;
      const top = y;
      const baseline = top + (lh + (ratios.asc - ratios.desc) * size) / 2;
      lines.push({ top, height: lh, baseline, atoms: cur.atoms, kind: block.kind as LaidLine["kind"] });
      y += lh;
      cur = { atoms: [], width: 0 };
    };

    for (const atom of atoms) {
      if (atom.text === "\n") {
        pushLine();
        continue;
      }
      const font = fontFor(atom.style, opts, size, isCode, isHeading ? (opts.headingWeight ?? 600) : 400);
      const w = measureText(atom.text, font);

      if (atom.text === " " && cur.atoms.length === 0) continue; // 行首空格丢弃

      const wouldOverflow = cur.width + w > maxWidth + 0.5;
      if (wouldOverflow && cur.atoms.length > 0) {
        const first = atom.text[0];
        const lastChar = cur.atoms[cur.atoms.length - 1]?.text.slice(-1) ?? "";
        // 行首禁则 / 行尾禁则:宁可轻微溢出也不拆开
        const hanging = NO_LINE_START.has(first) || NO_LINE_END.has(lastChar);
        if (!hanging) pushLine();
      }

      cur.atoms.push({ text: atom.text, x: indent + cur.width, width: w, font, style: atom.style, runId: atom.runId });
      cur.width += w;
    }
    pushLine();

    // 空块(比如只剩空行)也推进一点高度,避免重叠
    if (!lines.length) {
      lines.push({ top: y, height: lh, baseline: y + lh * 0.8, atoms: [], kind: block.kind as LaidLine["kind"] });
      y += lh;
    }
    if (isCode) y += opts.codePadBottom ?? 14;

    laid.push({
      kind: block.kind,
      top: blockTop,
      height: y - blockTop,
      size,
      lines,
      marker: block.marker,
      ordered: block.ordered,
      language: block.language,
      quote: block.quote,
    });
  });

  return { blocks: laid, height: y, ratios };
}

/* ---------- 批注矩形 ---------- */

export interface MarkRect {
  x: number;
  top: number;
  width: number;
  height: number;
}

export type MarkKind = NonNullable<InlineStyle["annot"]> | "strike";

export interface MarkGroup {
  runId: string;
  kind: MarkKind;
  /** 每行一个矩形;circle 只有合并后的一个。 */
  rects: MarkRect[];
  fontSize: number;
}

/**
 * 从排版结果里收集每种批注要画的位置。
 * - highlight / underline / strike / scribble:按行
 * - circle:合并成一个大框(与 `useMarkInk` 的 `mode: "box"` 一致)
 */
export function collectMarks(result: LayoutResult): MarkGroup[] {
  const groups = new Map<string, MarkGroup>();

  for (const block of result.blocks) {
    for (const line of block.lines) {
      for (const atom of line.atoms) {
        const kind: MarkKind | undefined = atom.style.annot ?? (atom.style.strike ? "strike" : undefined);
        if (!kind) continue;
        const g = groups.get(atom.runId) ?? { runId: atom.runId, kind, rects: [], fontSize: atom.font.size };
        const x0 = atom.x;
        const x1 = atom.x + atom.width;
        // 同一行里连续的同一 run 合并
        const last = g.rects[g.rects.length - 1];
        if (last && Math.abs(last.top - line.top) < 0.5) {
          const left = Math.min(last.x, x0);
          const right = Math.max(last.x + last.width, x1);
          last.x = left;
          last.width = right - left;
        } else {
          g.rects.push({ x: x0, top: line.top, width: x1 - x0, height: line.height });
        }
        g.fontSize = atom.font.size;
        groups.set(atom.runId, g);
      }
    }
  }

  // circle 合并成一个包围盒
  for (const g of groups.values()) {
    if (g.kind === "circle" && g.rects.length > 1) {
      const left = Math.min(...g.rects.map((r) => r.x));
      const right = Math.max(...g.rects.map((r) => r.x + r.width));
      const top = Math.min(...g.rects.map((r) => r.top));
      const bottom = Math.max(...g.rects.map((r) => r.top + r.height));
      g.rects = [{ x: left, top, width: right - left, height: bottom - top }];
    }
  }

  return [...groups.values()];
}
