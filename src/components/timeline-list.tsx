"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { NewNoteCard } from "@/components/new-note-card";
import { TimelineCard } from "@/components/timeline-card";
import type { MenuItemBook } from "@/components/shelf/note-menu";
import { ListPagination } from "@/components/shelf/list-pagination";
import type { TimelineNote } from "@/lib/memos/workspace";

/**
 * 工作区列表(Phase 6):新建入口 + 笔记卡。
 *
 * 卡片之间留白要够 —— 手绘纸的投影需要空间,挤在一起会糊成一片。
 *
 * Phase 54(用户实测反馈「整页能滚、只有中列能滚、滚动条可见」):
 * 桌面端首页改成 **整页固定 + 中列单独滚**。
 * - 本组件的根节点就是那个滚动容器(`.ll-col-scroll`,见 globals.css):
 *   `md:overflow-y-auto` + `md:overflow-x-clip`,滚轮 / 触控 / 键盘翻页都作用在它身上;
 * - `md:flex-1` 让它吃掉中栏签头以外的全部高度(父级 section 是 flex 列);
 * - 滚动条视觉隐藏,但滚动能力一点没减(`.ll-col-scroll` 只写 `scrollbar-width: none`);
 * - **不再用官方 `ScrollArea`** —— 它是「嵌套滚动容器」的组件,自带一支铅笔滚动标记,
 *   而需求明确要「中列滚动条不可见」;而且它当年被 Phase 16 用
 *   `overflow: visible !important` 关掉了内层滚动,留着只会变成一个抢滚轮的假容器。
 * - `tabIndex=0` + `role="region"`:可聚焦的滚动区是无障碍基线(键盘用户能直接翻页),
 *   焦点环走官方 `--ll-focus` token。
 * - `md:-mx-4 md:px-4`:容器的 padding box 向外扩 16px(卡片位置与宽度不变),
 *   给「手绘纸边外溢 ~5px」与「撕纸卡左上角的回形针 -left-3 ~12px」留出不被裁切的位置 ——
 *   横向是 `clip`(不产生横向滚动),不能靠 `overflow-clip-margin`
 *   (Chrome 只在两轴都是 `clip` 时才认它)。
 * - 移动端(<768)不加任何约束:整页照旧滚动。
 */

/**
 * 窄屏「分册」折叠条(Phase 37)。
 *
 * 375 视口下两栏把卡片压到 133px,所以 <640px 时侧栏收进顶部按钮,列表独占整行。
 * 桌面用 `sm:contents` 把包裹层「拆掉」,nav 重新成为两栏的 flex 直接子项 ——
 * ShelfSidebar 的 sticky 才能生效。折叠态用 `hidden`,children 始终只挂载一份:
 * 避免两个 ShelfSidebar 各自请求会话、各自挂一份日历。
 */
export function ShelfDock({ children }: { children: ReactNode }) {
  // 记住「打开时的 URL」:URL 一变(选中分册 / 标签)open 自然变 false,
  // 抽屉自动收起,列表回到视野。用派生值而不是 effect —— 避免在 effect 里同步 setState。
  const search = useSearchParams().toString();
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === search;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="shelf-dock"
        onClick={() => setOpenedAt(open ? null : search)}
        className="font-body inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-sm border border-line-soft bg-paper px-3 py-1.5 text-sm font-semibold text-ink select-none sm:hidden"
      >
        分册
        <span
          aria-hidden="true"
          className={`text-[0.7rem] text-pencil-text transition-transform ${open ? "rotate-180" : ""}`}
        >
          ▾
        </span>
      </button>
      <div
        id="shelf-dock"
        className={`${open ? "block" : "hidden"} max-sm:[&>nav]:static max-sm:[&>nav]:max-h-none max-sm:[&>nav]:w-full sm:contents`}
      >
        {children}
      </div>
    </>
  );
}

interface TimelineListProps {
  notes: TimelineNote[];
  /** 本地补充检索命中(跨批注边界),单独成段,不与服务端结果混排(Phase 21)。 */
  supplementNotes?: TimelineNote[];
  books: MenuItemBook[];
  /** 当前搜索词(命中高亮用)。 */
  query: string | null;
  /** 当前标签筛选。 */
  tag: string | null;
  /** 常用标签 Top N(侧栏底部折叠区)。 */
  topTags: { tag: string; count: number }[];
  /** 当前页码(从 1 开始)。 */
  page: number;
  /** 是否有下一页。 */
  hasNext: boolean;
}

export function TimelineList({
  notes,
  supplementNotes = [],
  books,
  query,
  tag,
  topTags,
  page,
  hasNext,
}: TimelineListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // 键盘翻页(Phase 54):桌面端文档不再滚动,浏览器默认的 PageUp/PageDown/Home/End
  // 会落到文档上 —— 结果是「按了没反应」。这里把它们改派给中列。
  // 输入框 / 可编辑区里不接管(那属于输入行为);移动端不接管(整页滚动照旧)。
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (!window.matchMedia("(min-width: 768px)").matches) return;
      const step = el.clientHeight * 0.9;
      let top: number;
      if (event.key === "PageDown") top = el.scrollTop + step;
      else if (event.key === "PageUp") top = el.scrollTop - step;
      else if (event.key === "Home") top = 0;
      else if (event.key === "End") top = el.scrollHeight;
      else return;
      event.preventDefault();
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="region"
      aria-label="笔记列表"
      className="ll-col-scroll min-h-0 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ll-focus) md:flex-1 md:-mx-4 md:px-4 md:overflow-y-auto md:overflow-x-clip md:overscroll-contain"
    >
      {/* Phase 47:首页(第 1 页)的常用标签行移到写卡之后 —— 三栏首张纸的上缘
          必须落在同一条顶线上,标签行不能垫在列表最顶上;第 2 页起没有写卡,照旧垫顶。 */}
      {page > 1 ? <TagFilterBar topTags={topTags} activeTag={tag} /> : null}
      {/* Phase 47:去掉 ul 的 pt-2 —— 第 1 页第 1 行就是写卡,它必须落在三栏共同
          顶线(y≈80,容器 pt-6)上;整个列表的顶部留白由页面网格统一给。 */}
      <ul className="flex flex-col gap-5 pb-6">
        {/* 新建入口:置顶空白卡(仅第一页显示) */}
        {page <= 1 ? (
          <li className="flex">
            <div className="w-full">
              <NewNoteCard />
            </div>
          </li>
        ) : null}
        {page <= 1 && topTags.length > 0 ? (
          <li className="list-none">
            <TagFilterBar topTags={topTags} activeTag={tag} />
          </li>
        ) : null}
        {notes.map((note, i) => (
          <li key={note.id} className="flex">
            <div className="w-full">
              {/* position:前 3 张强制整洁索引卡(Phase 47「先整后散」) */}
              <TimelineCard note={note} books={books} query={query} position={i} />
            </div>
          </li>
        ))}
      </ul>
      {/* 本地补充结果(Phase 21):服务端 CEL 匹配源码字符串,跨批注边界的词会漏;
          这里单独成段并明确标注,诚实说明来源,不与服务端命中混排。 */}
      {supplementNotes.length > 0 ? (
        <section
          aria-label="本地补充结果"
          className="mt-6 border-t border-line-soft pt-4"
        >
          {/* ps-4 避开卡片左上角撕边纸条的回形针,保证标注不被装饰压住。 */}
          <p className="font-body mb-3 ps-4 text-[0.8rem] leading-[1.45] text-pencil-text">
            本地补充结果(跨批注边界的词也能命中)
          </p>
          <ul className="flex flex-col gap-5 pb-6">
            {supplementNotes.map((note, i) => (
              <li key={note.id} className="flex">
                <div className="w-full">
                  <TimelineCard note={note} books={books} query={query} position={i} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ListPagination page={page} hasNext={hasNext} />
      {/* 底部留白:Phase 54 把网格容器的 pb-10 挪进了滚动区内部 ——
          末条卡片 / 分页条离视口下沿还留一段桌面,不会被切在边上。 */}
      <div aria-hidden="true" className="h-6 md:h-10" />
    </div>
  );
}

/** 常用标签 Top 10 —— 可折叠,不占常驻空间(ia-spec §5,裁决:kimi)。 */
function TagFilterBar({
  topTags,
  activeTag,
}: {
  topTags: { tag: string; count: number }[];
  activeTag: string | null;
}) {
  const params = useSearchParams();
  if (topTags.length === 0) return null;

  const setTag = (tag: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (tag) sp.set("tag", tag);
    else sp.delete("tag");
    return `/?${sp.toString()}`;
  };

  // 标签行与顶栏搜索框共用一套「次要控件」样式(Phase 13a 补丁):
  // border-line-soft 描边、rounded-sm 圆角、text-pencil-text、0.8rem 字号。
  // 分隔线也用同一个 line-soft token,避免同一屏出现三种铅笔灰。
  const chipBase = "font-body inline-flex h-7 items-center rounded-sm border px-2 text-[0.8rem] leading-none";
  return (
    <details className="mb-3 border-b border-line-soft pb-2">
      <summary className="font-body flex cursor-pointer list-none items-center gap-1.5 text-[0.8rem] text-pencil-text select-none hover:text-ink [&::-webkit-details-marker]:hidden">
        常用标签
        <span className="ll-num">({topTags.length})</span>
      </summary>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {topTags.map(({ tag: t, count }) => (
          <Link
            key={t}
            href={setTag(t === activeTag ? null : t)}
            aria-pressed={t === activeTag}
            className={
              t === activeTag
                ? `${chipBase} border-transparent bg-sticky-yellow text-ink`
                : `${chipBase} border-line-soft bg-paper text-pencil-text hover:border-pencil-mark hover:text-ink`
            }
          >
            #{t} <span className="ll-num ms-1">{count}</span>
          </Link>
        ))}
        {activeTag ? (
          <Link
            href={setTag(null)}
            className="font-body inline-flex h-7 items-center rounded-sm px-2 text-[0.8rem] text-red underline underline-offset-2"
          >
            清除筛选
          </Link>
        ) : null}
      </div>
    </details>
  );
}
