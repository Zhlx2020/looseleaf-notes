/**
 * 编辑器批注源码的 tokenize / 分片 —— 同时服务两个场景:
 *
 * 1. **写模式 overlay 遮蔽**(任务 2):把源码按字符切成「标签字符 / 批注内容 /
 *    普通文字」三段,overlay 层据此把 `<span data-annot>` 开闭标签用纸面色盖住,
 *    批注内容画 CSS 近似底色 / 线。这样用户写模式看不到裸标签,却能看见批注。
 *
 * 2. **预览态纸签定位**:替换 `content.indexOf(text)` 的「首个出现」近似
 *    (终审定性为正确性 bug:重复文本会贴错批注)。tokenize 产出批注区间,
 *    按选区在渲染文本里的比例位置选最近出现。
 *
 * 这里刻意用**相对 import**(`./markdown/types`)而不是 `@/` 别名,
 * 以便纯 Node 脚本(scripts/verify-*.mjs)直接 import 做安全/往返测试。
 */

/** 五态批注(highlight/circle/underline/scribble/strike)。 */
export type MarkKind = "highlight" | "circle" | "underline" | "scribble" | "strike";

/** `span[data-annot]` 的合法取值(删除线由 `<s>` 承载,不带 data-annot)。 */
const ANNOT_KINDS: readonly string[] = ["highlight", "circle", "underline", "scribble"];

export function isAnnotKind(value: unknown): value is MarkKind {
  return typeof value === "string" && ANNOT_KINDS.includes(value);
}

export function isMarkKind(value: unknown): value is MarkKind {
  return value === "strike" || isAnnotKind(value);
}

/** 一处批注在源码里的完整区间(含开闭标签),kind 是五态之一。 */
export interface AnnotSpan {
  kind: MarkKind;
  /** 开标签 `<span data-annot="…">` / `<s>` 的 [start, end)。 */
  openStart: number;
  openEnd: number;
  /** 批注内容(开闭标签之间)的 [start, end)。 */
  contentStart: number;
  contentEnd: number;
  /** 闭标签 `</span>` / `</s>` 的 [start, end)。 */
  closeStart: number;
  closeEnd: number;
}

interface TagToken {
  open: boolean;
  tag: "span" | "s";
  kind: MarkKind | null;
  start: number;
  end: number;
}

const TOKEN_RE = /<span data-annot="([a-z]+)">|<\/span>|<s>|<\/s>/g;

/** 源码里所有批注区间。用栈配对标签,正确处理嵌套与跨行。 */
export function tokenizeAnnots(text: string): AnnotSpan[] {
  const tokens: TagToken[] = [];
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    const raw = m[0];
    if (raw.startsWith("<span")) {
      const kind = m[1];
      tokens.push({
        open: true,
        tag: "span",
        kind: isAnnotKind(kind) ? kind : null,
        start: m.index,
        end: m.index + raw.length,
      });
    } else if (raw === "</span>") {
      tokens.push({ open: false, tag: "span", kind: null, start: m.index, end: m.index + raw.length });
    } else if (raw === "<s>") {
      tokens.push({ open: true, tag: "s", kind: "strike", start: m.index, end: m.index + raw.length });
    } else {
      tokens.push({ open: false, tag: "s", kind: null, start: m.index, end: m.index + raw.length });
    }
  }

  const stack: { tag: "span" | "s"; kind: MarkKind | null; openStart: number; openEnd: number }[] = [];
  const spans: AnnotSpan[] = [];
  for (const tok of tokens) {
    if (tok.open) {
      stack.push({ tag: tok.tag, kind: tok.kind, openStart: tok.start, openEnd: tok.end });
      continue;
    }
    // 找最近一个同 tag 的开标签;mismatch 时跳过(容错:正文里的裸 </span> 不应崩)
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].tag === tok.tag) {
        const open = stack.splice(i, 1)[0];
        if (open.kind) {
          spans.push({
            kind: open.kind,
            openStart: open.openStart,
            openEnd: open.openEnd,
            contentStart: open.openEnd,
            contentEnd: tok.start,
            closeStart: tok.start,
            closeEnd: tok.end,
          });
        }
        break;
      }
    }
  }
  spans.sort((a, b) => a.openStart - b.openStart);
  return spans;
}

/** overlay 用的分片。一个分片 = 一段连续同风格的字符。 */
export interface EditorSegment {
  text: string;
  style: "plain" | "tag" | MarkKind;
}

/**
 * 把源码切成 overlay 分片。
 *
 * 规则(与任务书一致):
 * - 开/闭标签字符 -> `tag`(纸面色,视觉隐形)
 * - 批注内容 -> 对应 kind(高亮=黄底 / 下划线·圈注=底部线 / 删除线=删除样式 / 涂鸦=铅笔线)
 * - 其余 -> `plain`(overlay 里透明,textarea 本体文字透出)
 *
 * 嵌套批注:内层优先(后写的 span 覆盖外层 content 的 kind);标签字符永远 `tag`。
 */
export function editorSegments(text: string): EditorSegment[] {
  const spans = tokenizeAnnots(text);
  const kindAt: (MarkKind | undefined)[] = new Array(text.length);
  const tagAt: boolean[] = new Array(text.length);

  for (const s of spans) {
    for (let i = s.openStart; i < s.openEnd; i++) tagAt[i] = true;
    for (let i = s.closeStart; i < s.closeEnd; i++) tagAt[i] = true;
    for (let i = s.contentStart; i < s.contentEnd; i++) kindAt[i] = s.kind; // 后写覆盖 = 内层优先
  }

  const segs: EditorSegment[] = [];
  let i = 0;
  while (i < text.length) {
    const style: EditorSegment["style"] = tagAt[i] ? "tag" : kindAt[i] ?? "plain";
    let j = i + 1;
    while (j < text.length) {
      const s2 = tagAt[j] ? "tag" : kindAt[j] ?? "plain";
      if (s2 !== style) break;
      j++;
    }
    segs.push({ text: text.slice(i, j), style });
    i = j;
  }
  return segs;
}

export interface EditorProjection {
  /** textarea / overlay 实际显示的文本，不含批注开闭标签。 */
  text: string;
  /** 每个可见文本边界对应的源码 offset，长度为 text.length + 1。 */
  rawOffsets: number[];
  /** 显式选区的右边界：批注末端在闭标签之前，而非下一可见字符之前。 */
  selectionEndOffsets: number[];
}

/**
 * 把批注源码投影成真正不占宽的可编辑文本。
 *
 * textarea 无法只隐藏几个字符而保留后续文字的位置，所以不能把原始 HTML
 * 塞进 textarea 后用纸色遮住。输入框与 overlay 都使用投影文本，工具栏
 * 和输入事件再通过 rawOffsets 回到源码坐标。
 */
export function projectEditorText(text: string): EditorProjection {
  const spans = tokenizeAnnots(text);
  const tags = spans.flatMap((s) => [
    { start: s.openStart, end: s.openEnd },
    { start: s.closeStart, end: s.closeEnd },
  ]).sort((a, b) => a.start - b.start);
  const rawOffsets: number[] = [];
  const selectionEndOffsets: number[] = [];
  let projected = "";
  let rawOffset = 0;

  for (const tag of [...tags, { start: text.length, end: text.length }]) {
    const visible = text.slice(rawOffset, tag.start);
    for (let i = 0; i <= visible.length; i++) {
      rawOffsets[projected.length + i] = rawOffset + i;
      selectionEndOffsets[projected.length + i] ??= rawOffset + i;
    }
    projected += visible;
    rawOffset = tag.end;
  }
  return { text: projected, rawOffsets, selectionEndOffsets };
}

export function visibleEditorSegments(text: string): EditorSegment[] {
  return editorSegments(text).filter((seg): seg is EditorSegment & { style: "plain" | MarkKind } => seg.style !== "tag");
}

/** 把 textarea 中可见文本的一次原生编辑同步回批注源码。 */
export function replaceVisibleRange(
  raw: string,
  visibleStart: number,
  visibleEnd: number,
  inserted: string,
): { text: string; selStart: number; selEnd: number } {
  const projection = projectEditorText(raw);
  const start = Math.max(0, Math.min(projection.text.length, visibleStart));
  const end = Math.max(start, Math.min(projection.text.length, visibleEnd));
  const rawStart = projection.rawOffsets[start] ?? raw.length;
  const rawEnd = projection.selectionEndOffsets[end] ?? raw.length;
  const text = raw.slice(0, rawStart) + inserted + raw.slice(rawEnd);
  const caret = start + inserted.length;
  return { text, selStart: caret, selEnd: caret };
}

/**
 * 在源码里定位 `needle` 的出现,按 `fraction`(选区在预览文本里的比例位置)
 * 选**最近**的那个出现,而不是首个。返回 [start, end) 或 null。
 *
 * `fraction` ∈ [0,1],取选区起点的比例位置;映射到 `text.length * fraction`
 * 附近找匹配。这是「尽力而为」的第二路径,写模式选区包裹才是主路径。
 */
export function locateOccurrence(text: string, needle: string, fraction: number): { start: number; end: number } | null {
  if (!needle) return null;
  const occurrences: number[] = [];
  let idx = text.indexOf(needle);
  while (idx >= 0) {
    occurrences.push(idx);
    idx = text.indexOf(needle, idx + 1);
  }
  if (occurrences.length === 0) return null;
  if (occurrences.length === 1) return { start: occurrences[0], end: occurrences[0] + needle.length };

  const target = Math.max(0, Math.min(1, fraction)) * text.length;
  let best = occurrences[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const o of occurrences) {
    const d = Math.abs(o - target);
    if (d < bestDist) {
      bestDist = d;
      best = o;
    }
  }
  return { start: best, end: best + needle.length };
}
