import * as React from "react";

import { ChatView } from "@/components/annotation/chat-view";
import { TaskCheckbox } from "@/components/annotation/task-checkbox";
import { ImageLightbox } from "@/components/annotation/image-lightbox";
import { ListItem } from "@/components/annotation/list-item";
import { textOfHast } from "@/components/note/heading-slug";
import { CodeBlock } from "@/components/ui/code-block";
import { Polaroid, PolaroidCaption, PolaroidImage } from "@/components/ui/polaroid";
import { Quote, QuoteText } from "@/components/ui/quote";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * 正文里的三种「信息结构」渲染映射(BRIEF-richer A/B + BRIEF-images F)。
 *
 * 它们都属于**正文层的信息结构**,不是手绘装饰 —— 手绘感来自上游组件自带:
 * - CodeBlock:打字机字体 + 双色色带语法高亮(自带深色代码底,是纸上的物件)
 * - Table:点阵纸底 + 铅笔线(自带,不额外套 Paper / 胶带)
 * - Polaroid:白色画框 + 手写说明(说明是「物件上的手写」,不是正文)
 *
 * 这些组件都是 `"use client"`;本模块是服务端模块,只是把它们作为
 * react-markdown 的 `components` 值引用 —— 客户端边界在组件内部。
 */

type Nodeish = { node?: unknown };

interface HastElementLike {
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastElementLike[];
  value?: string;
}

function hast(node: unknown): HastElementLike | undefined {
  return node as HastElementLike | undefined;
}

function nodeProp(node: unknown, key: string): string | undefined {
  const value = hast(node)?.properties?.[key];
  return typeof value === "string" ? value : undefined;
}

/** 从 code 节点的 `language-*` class 还原 fence 语言名。 */
function languageOf(node: unknown): string | undefined {
  const className = hast(node)?.properties?.className;
  if (!Array.isArray(className)) return undefined;
  for (const cls of className) {
    if (typeof cls === "string" && cls.startsWith("language-")) return cls.slice("language-".length);
  }
  return undefined;
}

/** 图片地址白名单:BRIEF-images F1 —— 只允许相对路径与 https。 */
function safeImageSrc(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const trimmed = src.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) return trimmed; // 相对路径(/file/attachments/...)
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return undefined; // http: / javascript: / data: 等一律拒绝
}

/** 图片 URL -> 稳定 seed(同一张图框形稳定,不同图各异)。 */
function hashOf(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

/* ---------- 代码块 ---------- */

/**
 * GFM fenced code block → CodeBlock。
 * react-markdown 会把 hast `pre` 节点作为 `node` 传进来;`pre.children[0]`
 * 是 `<code>`(携带 `language-*` class 与文本)。
 */
function CodeBlockPre({ node }: React.ComponentProps<"pre"> & Nodeish) {
  const codeNode = hast(node)?.children?.[0];
  const language = languageOf(codeNode);
  const codeText = (codeNode?.children?.[0]?.value ?? "").replace(/\n$/, "");

  // ```chat 围栏不是代码,是笔记里的一段对话(Phase 41)。语法是纯行文本,
  // 在 Memos 里原样存储;这里只换渲染,详情页与编辑器预览走同一条管线。
  if (language === "chat") {
    return <ChatView source={codeText} seed={`chat:${hashOf(codeText)}`} />;
  }

  // 官方 CodeBlock 自身 m-0(docs 站里由 dk-section 控制间距);正文里与 quote 同给 1.1em 块距。
  return (
    <CodeBlock
      code={codeText}
      language={language}
      seed={hashOf(codeText + (language ?? ""))}
      className="my-[1.1em]"
    />
  );
}

/* ---------- 表格 ---------- */

function Thead({ ...rest }: React.ComponentProps<"thead"> & Nodeish) {
  return <TableHeader {...rest} />;
}

function Tbody({ ...rest }: React.ComponentProps<"tbody"> & Nodeish) {
  return <TableBody {...rest} />;
}

function Tr({ ...rest }: React.ComponentProps<"tr"> & Nodeish) {
  return <TableRow {...rest} />;
}

function TableWrap({ node, children }: React.ComponentProps<"table"> & Nodeish) {
  // 表头行数:≥ 8 行数据时 sticky(补充任务 3 的定版),否则平铺。
  const tbody = hast(node)?.children?.find((c) => c.tagName === "tbody");
  const bodyRows = (tbody?.children ?? []).filter((c) => c.tagName === "tr").length;
  const sticky = bodyRows >= 8;
  return (
    <Table sticky={sticky} containerClassName={sticky ? "max-h-72" : undefined}>
      {children}
    </Table>
  );
}

/** 表格的 th/td 对齐:GFM 会给 td/th 写 `align="left|center|right"`。 */
function alignClass(align: string | undefined): string | undefined {
  if (align === "center") return "text-center";
  if (align === "right") return "text-end";
  return undefined;
}

/**
 * 表头:官方 `TableHead` 自带 `font-script`(19px 拉丁手写体),中文会 fallback 到系统字体
 * 造成「手写英文 + 黑体中文」的割裂(§3.1,与 QuoteText 同一类问题)。Phase 11b T5 起
 * 映射层覆盖成系统中文字体栈 + 正文档字重/行高,保留 ink-you 色与官方的对齐方式。
 * 字号 19px 对中文表头偏大(表格正文 15px),收到 0.95em 与正文拉开一档。
 */
const TH_FONT = "font-body text-[0.95em] leading-[1.6] font-semibold";

function Th({ node, children, ...rest }: React.ComponentProps<"th"> & Nodeish) {
  return (
    <TableHead className={cn(alignClass(nodeProp(node, "align")), TH_FONT)} {...rest}>
      {children}
    </TableHead>
  );
}

function Td({ node, children, ...rest }: React.ComponentProps<"td"> & Nodeish) {
  return (
    <TableCell className={alignClass(nodeProp(node, "align"))} {...rest}>
      {children}
    </TableCell>
  );
}

/* ---------- 图片 ---------- */

/**
 * 图片 → 宝丽来;非法地址降级成普通链接文字。
 *
 * Phase 13b B1:
 * - 宽度从组件默认 w-64 放开到正文列全宽(`w-full`,tailwind-merge 会吃掉 w-64),
 *   照片按自身比例等比展示 —— 白框还在,比例不失真。
 * - 照片包进 ImageLightbox:点击全屏放大,Esc / 点遮罩关闭。
 *
 * Phase 20 任务 1:正文图统一尺寸锚定 ——
 * - 照片窗给一个固定 `aspect-[4/3]` 占位,图片加载前就把高度占住,不再等图到了才撑开(防跳动);
 * - `max-h-[28rem]` 封顶,超大图缩进上限内(要看原图点开 lightbox,遮罩里 85vh 自适配);
 *
 * Phase 39:宝丽来形制向官网看齐 ——
 * - `fastener="pin" fastenerTone="tomato"`:顶部居中的红色图钉(官方 Fastener 的 pin 形制);
 * - `object-contain` 把整张图缩放进 4:3 照片窗(超宽/超长图完整可见,不裁主体),纸色背景兜住留白;
 * - 点击打开的仍是**未裁剪原图**:ImageLightbox 的 `src` 与这里同源,遮罩内 `object-contain` 完整展示。
 *
 * Phase 43:用户反馈详情页图片过大 —— 外框由正文列全宽(660px)收敛到
 * `max-w-[26rem]`(416px,含纸框内边距后照片窗 388×291)并水平居中;
 * 照片窗仍由 `aspect-[4/3]` 派生高度,`max-h-[28rem]` 继续兜底。
 */
function PolaroidFigure({ node }: React.ComponentProps<"img"> & Nodeish) {
  const raw = nodeProp(node, "src");
  const src = safeImageSrc(raw);
  const alt = nodeProp(node, "alt");

  if (!src) {
    if (alt) {
      return (
        <span className="block">
          {alt}
          {raw ? <span className="text-pencil-text">（图片地址被拒绝：{raw}）</span> : null}
        </span>
      );
    }
    return null;
  }

  return (
    <Polaroid
      seed={hashOf(src)}
      fastener="pin"
      fastenerTone="tomato"
      className="mx-auto my-6 w-full max-w-[26rem]"
    >
      <PolaroidImage
        label={alt || undefined}
        seed={hashOf(src)}
        className="aspect-[4/3] max-h-[28rem] bg-paper [&_img]:absolute [&_img]:inset-0 [&_img]:object-contain"
      >
        {/* 触发器 span 与 img 都绝对定位铺满照片窗:
            aspect-ratio 派生的高度对百分比子元素不是「确定高度」,`h-full` 会退化成 auto,
            图片就会按自然高溢出。inset-0 直接以照片窗为包含块,object-contain
            在 4:3 框内完整缩放(超宽留上下、超长留左右),点击区仍是整个照片窗。 */}
        <ImageLightbox src={src} alt={alt ?? ""} className="absolute inset-0">
          {/* note.css 的 `.ll-note-prose img { height:auto }` 与组件里的
              `[&_img]:size-full` 同特异性且后加载,会把 height:100% 压回 auto;
              这里用 inline style 拿回确定高度,object-contain 才能按 4:3 照片窗等比缩放。 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt ?? ""}
            loading="lazy"
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        </ImageLightbox>
      </PolaroidImage>
      {alt ? <PolaroidCaption>{alt}</PolaroidCaption> : null}
    </Polaroid>
  );
}

/* ---------- 段落 ---------- */

/**
 * 只含一张图片的段落不要包 `<p>` —— 宝丽来是 figure(块级),塞进 `<p>`
 * 会产生 `<p><figure></figure></p>` 的非法嵌套。单独一行 `![alt](url)`
 * 正好是这种情形,直接把 figure 顶到块级位置。
 */
function Paragraph({ node, children }: React.ComponentProps<"p"> & Nodeish) {
  const kids = hast(node)?.children ?? [];
  const onlyImg = kids.length === 1 && kids[0]?.tagName === "img";
  if (onlyImg) return <>{children}</>;
  return <p>{children}</p>;
}

/* ---------- 分割线(Phase 13b render ③) ---------- */

/**
 * Markdown `---` → vendored Separator 手绘虚线。
 *
 * 官方在正文里用 ink 虚线分隔(不是浏览器 `<hr>` 的细实线)。这里把 thematic
 * break 换成白名单 `Separator`(`variant="dashed"`),回归手绘。笔迹种子取
 * 正文块内容 hash,同一篇里不同位置的分割线形状各异、刷新不变(§3.9 种子纪律)。
 *
 * Separator 是客户端组件(ink 需运行时测量),而本模块是服务端模块,这里只是把它
 * 作为 react-markdown 的 `components` 值引用 —— 客户端边界在 Separator 内部。
 */
function ThematicBreak({ node }: React.ComponentProps<"hr"> & Nodeish) {
  // 种子用节点在源码里的起始偏移(§3.9):同一篇里不同位置的分割线形状各异,
  // 同一位置刷新后形状不变;同一篇写多条 `---` 不会画出重复的线。
  const offset = startOffset(node);
  const seed = offset === undefined ? "hr" : `hr:${offset}`;
  return <Separator variant="dashed" seed={seed} className="my-[1.6em]" />;
}

/* ---------- 列表要点(Phase 13b render ②) ---------- */

/**
 * `ul` / `ol` 的 `li` → 手绘要点(圆点 / 对勾)。
 * 有序信息在父元素,故用客户端组件在 mount 后按父元素 tagName 判定(见 list-item.tsx)。
 */
function Li({ node, children, ...rest }: React.ComponentProps<"li"> & Nodeish) {
  // `node` 是 react-markdown 注入的 hast 节点;此处不消费,但必须从 props 里
  // 摘出来(否则会随 ...rest 泄漏到 <li> DOM 上)。有序信息在父元素,见 list-item.tsx。
  void node;
  return <ListItem {...rest}>{children}</ListItem>;
}

/* ---------- 任务列表勾选框(Phase 9c C1) ---------- */

/** 节点在源码里的起始偏移 —— rehype-sanitize 会保留 position,用它做稳定
 *  种子:同一个勾选框刷新后形状不变,不同勾选框各异(§3.9 种子纪律)。 */
function startOffset(node: unknown): number | undefined {
  const start = (node as { position?: { start?: { offset?: number } } } | undefined)?.position?.start;
  const offset = start?.offset;
  return typeof offset === "number" ? offset : undefined;
}

/**
 * GFM `- [ ]` / `- [x]` 的 checkbox → 手绘勾选框(阅读态)。
 *
 * sanitize 的 GitHub schema 强制 `input` 为 `type=checkbox` + `disabled`,
 * 所以这里只可能是任务列表的勾选框,直接换渲染即可。勾选状态来自
 * `checked` 属性(只读,不接交互)。
 */
function TaskInput({ node }: React.ComponentProps<"input"> & Nodeish) {
  const checked = hast(node)?.properties?.checked === true;
  const offset = startOffset(node);
  return <TaskCheckbox checked={checked} seed={offset === undefined ? undefined : `task:${offset}`} />;
}

/* ---------- 引用(Phase 9c C2) ---------- */

/**
 * blockquote → 官方手绘引用线(上下两对手绘引号)。
 *
 * 引文文字是正文层:官方组件自带的 `font-script` 是拉丁手写体,中文会
 * fallback 到系统字体造成割裂(§3.1),所以这里覆盖成系统中文字体栈
 * (`font-body`)与正文行高,只保留组件的手绘引号笔迹。
 * 笔迹种子取引文文本的 hash —— 同一段引用刷新后形状不变。
 *
 * **左边框与留白**:note.css 的 `.ll-note-prose blockquote` 兜底规则用 `:not(.ll-note-quote)`
 * 排除了组件渲染的引用(Phase 11b 起由本文件与 note.css 同一所有者协调),所以这里不再
 * 需要 inline style 归零边距 —— 只挂 `ll-note-quote` 类名做排除标记。
 * 引号留白用组件自带的 size=sm padding(ps-10)。
 */
function QuoteBlock({ node, children }: React.ComponentProps<"blockquote"> & Nodeish) {
  const text = textOfHast(node);
  return (
    <Quote className="my-[1.1em] w-full">
      <QuoteText
        size="sm"
        tone="pencil"
        seed={hashOf(text)}
        className="ll-note-quote font-body text-[1.02rem] leading-[1.85] text-pencil-text"
      >
        {children}
      </QuoteText>
    </Quote>
  );
}

/** 给 react-markdown 用的块级 components 增量(叠加到批注 components 上)。 */
export const EXTRA_BLOCK_COMPONENTS = {
  pre: CodeBlockPre,
  p: Paragraph,
  hr: ThematicBreak,
  li: Li,
  table: TableWrap,
  thead: Thead,
  tbody: Tbody,
  tr: Tr,
  th: Th,
  td: Td,
  img: PolaroidFigure,
  input: TaskInput,
  blockquote: QuoteBlock,
} as const;

export type ExtraComponents = typeof EXTRA_BLOCK_COMPONENTS;
