import Markdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";

import { AnnotationMark } from "@/components/annotation/annotation-mark";
import { EXTRA_BLOCK_COMPONENTS } from "@/components/annotation/render-extra";
import { headingId, textOfHast } from "@/components/note/heading-slug";
import { Icon } from "@/components/ui/icon";
import { rehypeAnnotate } from "@/lib/markdown/annotate";
import { markdownSchema } from "@/lib/markdown/schema";
import { rehypeHashtags } from "@/lib/markdown/tags";
import { isMarkKind, type MarkKind } from "@/lib/markdown/types";
import { cn } from "@/lib/utils";

/**
 * 笔记正文的 Markdown 渲染器。
 *
 * 管线(顺序不能换,见 BRIEF「已实测:管线与 schema」):
 *   remark-parse → remark-gfm → remark-rehype → rehype-raw → rehype-sanitize
 *   → rehype-hashtags → rehype-annotate
 *
 * - `rehype-raw` 必须在 `rehype-sanitize` 之前:先把正文里的内联 HTML 解析成
 *   真正的 hast 元素,再交给白名单过滤。反过来的话白名单看到的是 raw 节点。
 * - `rehype-hashtags`(Phase 20 任务 2)把正文内联 `#标签` 换成可点筛选链接,
 *   与详情页顶部标签行同款;它只产出纯文本与自家 `a`,在 sanitize 之后即可。
 * - `rehype-annotate` 在 sanitize 之后:它只做两件事 —— 标出哪些元素是批注、
 *   给每个批注分配稳定种子。产出的属性是我们自己的,不需要再过白名单。
 * - 这个组件跑在服务端(没有 "use client"),所以 remark/rehype 整条管线不进
 *   客户端 bundle;只有批注元素会变成客户端边界。
 */

type Nodeish = { node?: unknown };

function nodeProp(node: unknown, key: string): string | undefined {
  const properties = (node as { properties?: Record<string, unknown> } | undefined)?.properties;
  const value = properties?.[key];
  return typeof value === "string" ? value : undefined;
}

function markKindOf(node: unknown): MarkKind | null {
  const kind = nodeProp(node, "dataAnnotKind");
  return isMarkKind(kind) ? kind : null;
}

/** 把 children 交给批注组件;不是批注时按原标签渲染。 */
function mark(kind: MarkKind, seed: string | undefined, children: React.ReactNode) {
  return (
    <AnnotationMark kind={kind} seed={seed}>
      {children}
    </AnnotationMark>
  );
}

function SpanMark({ node, children, ...rest }: React.ComponentProps<"span"> & Nodeish) {
  const kind = markKindOf(node);
  if (kind) return mark(kind, nodeProp(node, "dataAnnotSeed"), children);
  return <span {...rest}>{children}</span>;
}

function StrikeMark({ node, children, ...rest }: React.ComponentProps<"s"> & Nodeish) {
  const kind = markKindOf(node);
  if (kind) return mark(kind, nodeProp(node, "dataAnnotSeed"), children);
  return <s {...rest}>{children}</s>;
}

function DelMark({ node, children, ...rest }: React.ComponentProps<"del"> & Nodeish) {
  const kind = markKindOf(node);
  if (kind) return mark(kind, nodeProp(node, "dataAnnotSeed"), children);
  return <del {...rest}>{children}</del>;
}

function UnderlineMark({ node, children, ...rest }: React.ComponentProps<"u"> & Nodeish) {
  const kind = markKindOf(node);
  if (kind) return mark(kind, nodeProp(node, "dataAnnotSeed"), children);
  return <u {...rest}>{children}</u>;
}

function HighlightMark({ node, children, ...rest }: React.ComponentProps<"mark"> & Nodeish) {
  const kind = markKindOf(node);
  if (kind) return mark(kind, nodeProp(node, "dataAnnotSeed"), children);
  return <mark {...rest}>{children}</mark>;
}

/** 标题是单行行内内容,不要被包成段落。 */
function InlineParagraph({ children }: React.ComponentProps<"p">) {
  return <>{children}</>;
}

/**
 * 标题里是否已经有链接(正文内联 `#标签` 会被 rehypeHashtags 变成 `<a>`)。
 *
 * 官方 AnchorHeading 把整段标题包进 `<a>`;嵌套 `<a>` 是非法 HTML,
 * 浏览器解析时会拆开外层链接 —— SSR 的 DOM 与 React 期望的树不一致,
 * 直接报 hydration mismatch。所以标题里已有链接时,只把末尾的链接图标单独包一层。
 */
function hasLinkChild(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as { type?: string; tagName?: string; children?: unknown[] };
  if (n.type === "element" && n.tagName === "a") return true;
  return (n.children ?? []).some(hasLinkChild);
}

/**
 * 正文 h2/h3 加稳定 id —— 侧边索引(Toc)跳转的锚点。
 *
 * 悬停形态照搬官方文档站的 AnchorHeading(upstream `src/docs/kit/Section.tsx`):
 * 标题文字挂在一个指向自身 id 的锚点上,hover 时出马克笔色下划线
 * (`decoration-marker decoration-2 underline-offset-4 hover:underline`),
 * 同时末尾的链图标由 `opacity-0` 淡入到 60%(`group-hover/heading` /
 * `group-focus-within/heading`,键盘聚焦同样可见)。
 *
 * 官方用的是拉丁手写体标题(font-script),中文会 fallback 割裂(风格宪法 §3.1),
 * 所以只借它的**交互形态**,字体与配色仍由 note.css 的正文层规则决定。
 */
function HeadingWithId({ node, level, children, ...rest }: React.ComponentProps<"h2" | "h3"> & Nodeish & { level: number }) {
  const text = textOfHast(node);
  const id = headingId(text);
  const Tag = (level === 3 ? "h3" : "h2") as "h2";
  const icon = (
    <Icon
      name="link"
      size={16}
      className="ms-2 inline-block align-baseline opacity-0 transition-opacity duration-(--ll-dur-hover) group-focus-within/heading:opacity-60 group-hover/heading:opacity-60"
    />
  );
  const headingClass = cn("group/heading outline-offset-4", rest.className);
  // 标题里已有链接(内联 #标签)时不能嵌套 <a>:只给末尾图标单独挂锚点。
  if (hasLinkChild(node)) {
    return (
      <Tag id={id} tabIndex={-1} {...rest} className={headingClass}>
        {children}
        <a href={`#${id}`} className="ll-heading-anchor decoration-marker decoration-2 underline-offset-4 hover:underline" aria-label="本节链接">
          {icon}
        </a>
      </Tag>
    );
  }
  return (
    <Tag id={id} tabIndex={-1} {...rest} className={headingClass}>
      <a href={`#${id}`} className="ll-heading-anchor decoration-marker decoration-2 underline-offset-4 hover:underline">
        {children}
        {icon}
      </a>
    </Tag>
  );
}

const MARK_COMPONENTS: Components = {
  span: SpanMark,
  s: StrikeMark,
  del: DelMark,
  u: UnderlineMark,
  mark: HighlightMark,
};

const BLOCK_COMPONENTS: Components = {
  ...MARK_COMPONENTS,
  ...EXTRA_BLOCK_COMPONENTS,
  h2: (props) => <HeadingWithId {...props} level={2} />,
  h3: (props) => <HeadingWithId {...props} level={3} />,
};

const INLINE_COMPONENTS: Components = {
  ...MARK_COMPONENTS,
  p: InlineParagraph,
};

export interface NoteContentProps {
  /** Markdown 原文(已剥掉 `<!--ll:...-->` 元数据)。 */
  content: string;
  /** 笔迹种子前缀 —— 用 memo id(标题再带 `:title`),保证刷新后形状不变。 */
  seed: string;
  /** 行内模式:标题用,不生成 `<p>` 包裹。 */
  inline?: boolean;
}

export function NoteContent({ content, seed, inline = false }: NoteContentProps) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[
        rehypeRaw,
        [rehypeSanitize, markdownSchema],
        rehypeHashtags,
        [rehypeAnnotate, { seed }],
      ]}
      components={inline ? INLINE_COMPONENTS : BLOCK_COMPONENTS}
    >
      {content}
    </Markdown>
  );
}
