/**
 * 正文内联 `#标签` → 可点筛选链接(Phase 20 任务 2)。
 *
 * 目标:正文里的 `#排版` 与详情页顶部标签行同款 —— 蓝色下划线链接,点击回首页
 * 按该标签筛选,对齐 Memos 原生标签语义。样式不在这里写:产出的是普通 `<a>`,
 * 详情页与编辑器预览都在 `.ll-note-prose` 里,自动命中 `.ll-note-prose a` 规则
 * (`src/app/note/note.css` 的 ll-link 色 / 700 / 1.5px 下划线)。
 *
 * 为什么走 rehype 插件而不是改 Markdown 语法:
 * - `#标签` 本来就是 Memos 的标签写法,不需要自造语法。
 * - 插件跑在 `rehype-sanitize` 之后,只把文本节点切成「文本 + 我们生成的 a」,
 *   href 由插件自己编码,不引入用户可控的标签/属性。
 *
 * 边界纪律(避免误伤):
 * - 只在文本节点里找,跳过 `a` / `code` / `pre` 等子树——链接里不套链接,
 *   代码里的 `#include` 不是标签。
 * - `#` 必须在词首(行首、空白或左括号/引号/中文标点之后),`C#`、`foo#bar`
 *   不会被当成标签。
 * - 标签字符只允许字母 / 数字 / `_` / `-` / `/`(Memos 支持层级标签),
 *   中文、日文、韩文都属于 `\p{L}`。
 */

type HastProperties = Record<string, unknown>;

interface HastNode {
  type: string;
  tagName?: string;
  properties?: HastProperties;
  children?: HastNode[];
  value?: string;
}

interface HastText {
  type: "text";
  value: string;
}

interface HastElement {
  type: "element";
  tagName: string;
  properties: HastProperties;
  children: HastNode[];
}

/** 这些子树里的 `#` 一律不当作标签。 */
const SKIP_TAGS = new Set(["a", "code", "pre", "script", "style", "kbd", "samp", "textarea"]);

/** 标签主体:字母 / 数字 / 下划线 / 连字符 / 斜杠。 */
const TAG_RE = /#([\p{L}\p{N}_/-]+)/gu;

/**
 * 允许出现在 `#` 前面的字符。行首也算。
 * 左括号 / 引号 / 中文标点之后允许,`foo#bar` 这种词中井号不允许。
 */
const TAG_BOUNDARY = new Set([
  ..." \t\r\n(（[【「『〈《\"'“‘，。、；：！？,.;:!?",
]);

function isBoundary(prev: string): boolean {
  return TAG_BOUNDARY.has(prev) || /\s/.test(prev);
}

/** 去掉标签尾部残留的分隔符(`#tag/` / `#tag-`)。 */
function trimTag(tag: string): string {
  return tag.replace(/[/-]+$/u, "");
}

/** 把一段纯文本切成文本节点与标签链接节点。 */
function splitTextNode(value: string): HastNode[] {
  const out: HastNode[] = [];
  let last = 0;

  TAG_RE.lastIndex = 0;
  for (let m = TAG_RE.exec(value); m; m = TAG_RE.exec(value)) {
    const start = m.index;
    if (start > 0 && !isBoundary(value[start - 1])) continue;
    const tag = trimTag(m[1]);
    if (!tag) continue;

    if (start > last) out.push({ type: "text", value: value.slice(last, start) } satisfies HastText);

    out.push({
      type: "element",
      tagName: "a",
      properties: {
        href: `/?tag=${encodeURIComponent(tag)}`,
        // 给验证与后续样式留一个稳定钩子;渲染成 data-tag="排版"。
        dataTag: tag,
      },
      children: [{ type: "text", value: `#${tag}` }],
    } satisfies HastElement);

    last = start + m[0].length;
  }

  if (last === 0) return [{ type: "text", value } satisfies HastText];
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

function walk(node: HastNode): void {
  const children = node.children;
  if (!children || children.length === 0) return;

  const next: HastNode[] = [];
  for (const child of children) {
    if (child.type === "text" && typeof child.value === "string") {
      next.push(...splitTextNode(child.value));
      continue;
    }
    if (child.type === "element" && SKIP_TAGS.has(child.tagName ?? "")) {
      next.push(child);
      continue;
    }
    walk(child);
    next.push(child);
  }
  node.children = next;
}

export function rehypeHashtags() {
  return function hashtags(tree: HastNode): HastNode {
    walk(tree);
    return tree;
  };
}
