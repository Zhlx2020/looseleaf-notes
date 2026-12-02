import { Suspense } from "react";
import { connection } from "next/server";

import { TopBar } from "@/components/chrome/topbar";
import { DeskDoodle } from "@/components/chrome/desk-doodle";
import { DeskObjects } from "@/components/desk-objects";
import { ShelfSidebarV2 } from "@/components/shelf/shelf-sidebar-v2";
import { PaperStats } from "@/components/shelf/paper-stats";
import { TimelineEmpty } from "@/components/timeline-empty";
import { TimelineError } from "@/components/timeline-error";
import { TimelineList } from "@/components/timeline-list";
import { TimelineSkeleton } from "@/components/timeline-skeleton";
import {
  loadWorkspaceNotes,
  loadBooks,
  loadNoteStats,
  loadTopTags,
  parseDateRange,
  type ListView,
} from "@/lib/memos/workspace";

/**
 * 首页 = 「全部」—— 笔记管理体系(Phase 6)。
 *
 * 两栏布局(ia-spec §2):左侧纸签栏(分类)+ 右侧列表;
 * 详情仍是独立纸面页 `/note/[uid]`,不做三栏(批注测量与画板需要完整宽度)。
 *
 * Phase 47 整体构图(首页三席审美会裁决):三栏网格 232 / minmax(0,1fr) / 240,
 * 容器 1300px 居中;顶栏落底 + 24px 桌面后三栏首张纸上缘同线;
 * 中栏前 3 张卡整洁索引卡、第 4 张起撕纸(「先整后散」,见 timeline-card.tsx)。
 *
 * 顶栏(Phase 11a S1;Phase 13a A1 收敛)是官方 `dk-topbar` 的本地化:sticky 米白纸 + logo + 导航 tabs + 搜索输入框。
 * 它读 searchParams(当前视图),所以放 page.tsx 并包在 Suspense 里,不进 layout.tsx
 * (layout 级 client 组件读 searchParams 会让所有路由退回客户端渲染)。
 *
 * Phase 13a A1(用户实测「首页搜索,写一张重复」):列表区搜索框删除(顶栏输入框是唯一搜索入口),
 * 新建入口收敛为列表置顶空白卡(顶栏按钮删除)。
 *
 * 视图状态走 URL:?view=<uuid|all|loose|archive>&q=<搜索词>&tag=<标签>。
 * searchParams 与 Memos 取数都在 <Suspense> 内(cacheComponents 要求),
 * 外壳先渲染,列表流式补上。
 *
 * Phase 54(用户实测反馈「整页能滚、只有中列能滚、滚动条可见」):桌面端改成
 * **整页固定 + 中列单独滚**:
 * - `main` 高度锁到视口(`md:h-dvh`)并 `md:overflow-hidden` —— 顶栏与三栏网格都不滚;
 * - 网格容器给单行 `minmax(0,1fr)`,三栏各占一格,行高即视口剩余高度;
 * - 中栏是 flex 列:签头固定,下面的列表是唯一滚动区(`timeline-list.tsx` 的 `.ll-col-scroll`);
 * - 移动端(<768)保持原样:整页滚动,`md:` 断点以下不加任何高度约束。
 * 断点取 768px,与官方 `useIsMobile`(MOBILE_BREAKPOINT=768)对齐 —— 侧栏在窄屏
 * 收进抽屉,此时中列独占整行,没有「三栏」可言,也就没有「固定三栏」的意义。
 */

export default async function WorkspacePage({ searchParams }: PageProps<"/">) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="ll-desk ll-timeline-desk relative isolate flex min-h-dvh flex-col outline-none md:h-dvh md:min-h-0 md:overflow-hidden"
    >
      {/* 桌面杂物(回形针 + 咖啡渍):纯装饰、固定视口角落、窄屏隐藏(Phase 19) */}
      <DeskObjects seed="timeline-desk" />
      {/* 顶栏读 searchParams,放进 Suspense:外壳先渲染,顶栏流式补上 */}
      <Suspense fallback={<TopBarFallback />}>
        <TopBar />
      </Suspense>
      {/* searchParams 的访问放进 Suspense:外壳先渲染,列表流式补上(cacheComponents) */}
      <Suspense fallback={<PageFallback />}>
        <WorkspaceBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** 顶栏未就绪时的占位:撑出同样高度(sticky 56px + 顶部 8px),避免布局跳动。 */
function TopBarFallback() {
  return <div aria-hidden="true" className="h-14 pt-2" />;
}

function PageFallback() {
  return (
    <div className="mx-auto grid w-full max-w-[1300px] flex-1 grid-cols-1 gap-y-4 px-4 pt-6 pb-10 sm:grid-cols-[232px_minmax(0,1fr)] sm:gap-x-6 sm:px-8 xl:grid-cols-[232px_minmax(0,1fr)_240px] md:min-h-0 md:grid-rows-[minmax(0,1fr)] md:pb-0">
      {/* 窄屏的「分册」折叠条占位(Phase 37),避免流式补上时跳动 */}
      <div className="h-9 w-24 rounded-sm bg-pencil-mark/15 sm:hidden" aria-hidden="true" />
      <aside className="hidden sm:block" aria-hidden="true" />
      <section className="min-w-0 md:flex md:flex-col md:min-h-0" />
      {/* 右栏统计卡占位(Phase 42 / Phase 47 同宽 240px),与 WorkspaceBody 的 aside 同宽同位 */}
      <aside className="hidden xl:block" aria-hidden="true" />
    </div>
  );
}

/** 参数解析 + 两栏内容(在 Suspense 内,允许读 searchParams 与动态数据)。 */
async function WorkspaceBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // 列表依赖「当前时间」(相对时间)与 Memos 实时数据,整块在请求期渲染。
  // 显式 connection() 让 PPR 把它当作动态洞,避免静态预渲染阶段触碰 Date.now()。
  await connection();
  const resolved = await searchParams;
  const one = (key: string): string => {
    const v = resolved[key];
    return typeof v === "string" ? v : "";
  };
  const raw = { view: one("view"), q: one("q"), tag: one("tag"), date: one("date"), page: one("page") };
  const view = (raw.view || "all") as ListView;
  // 日历点出来的日期(Phase 33):非法值按未筛选处理,免得拿坏参数去打 Memos。
  const date = parseDateRange(raw.date) ? raw.date : "";
  const pageNum = Number(raw.page);
  const page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;

  const [booksResult, stats] = await Promise.all([loadBooks(), loadNoteStats()]);
  // 分册视图的签头直接用分册名(Phase 13a A3:0 条的分册也要有明确的「你在哪」反馈)
  const book = booksResult.books.find((b) => b.id === view);

  return (
    /* Phase 47 三栏构图(会议裁决):容器 1300px 居中 + px-8,1600 视口两侧外边距
       对称(各 150px);列宽 232 / minmax(0,1fr) / 240,栏距 24px(gap-x-6),
       中栏内容宽 ≈716px。pt-6 = 顶栏落底(y≈56)后的 24px 桌面,三栏首张纸的
       上缘同线(y≈80)—— 右栏不再有 pt-5,左纸板以自身 self-start 落在同一行。
       Phase 54:`md:grid-rows-[minmax(0,1fr)]` 给网格定死一行(行高 = 视口剩余高度),
       `md:min-h-0` 让它能在 flex 列里收缩,`md:pb-0` 把底部留白让给中列内部。 */
    <div className="mx-auto grid w-full max-w-[1300px] flex-1 grid-cols-1 gap-y-4 px-4 pt-6 pb-10 sm:grid-cols-[232px_minmax(0,1fr)] sm:gap-x-6 sm:px-8 xl:grid-cols-[232px_minmax(0,1fr)_240px] md:min-h-0 md:grid-rows-[minmax(0,1fr)] md:pb-0">
      <ShelfSidebarV2
        books={booksResult.books}
        looseCount={booksResult.loose}
        error={booksResult.error}
      />
      <section className="min-w-0 md:flex md:flex-col md:min-h-0">
        {/* Phase 47:「全部 / 散页 / 归档」不再显示纸外签头 —— 它悬在首张纸上方,
            是三栏顶线对不上的直接来源;当前视图由顶栏 nav 的 ll-swipe 与侧栏选中态表达。
            分册名与日期筛选保留:它们是「你在哪 / 筛了什么」的功能反馈(Phase 13a A3)。
            Phase 54:签头固定在中栏顶部(shrink-0),下面才是唯一可滚的列表区。 */}
        {book?.title || date ? <ListHeader view={view} bookTitle={book?.title} date={date} /> : null}
        <Suspense fallback={<TimelineSkeleton />}>
          <WorkspaceContent
            view={view}
            q={raw.q}
            tag={raw.tag}
            date={date}
            page={page}
            bookTitle={book?.title}
          />
        </Suspense>
      </section>
      {/* Phase 42 右栏统计卡:xl(≥1280)起显示。
          Phase 47:去掉 pt-5、宽度交给网格列(240px),上缘与左纸板 / 写卡同线。
          两栏都不跟随滚动(需求②):右栏与左纸板一样是普通流里的 self-start 块,
          页面滚动时一起滚走 —— 侧栏不再是「贴在屏幕上」的第二套导航。 */}
      <aside className="hidden self-start xl:block">
        <PaperStats stats={stats} />
        {/* 首页桌面装饰(静态手绘涂鸦,官方 Doodle,无动画 —— Phase 55 撤掉了 Boil 沸腾效果):
            贴在统计卡下方那片空白里,不压卡片、不压正文。
            「咖啡杯 + 小星芒」= 桌面上喝过的一杯 + 一点小亮光;
            咖啡杯与桌面右下角的咖啡渍(DESK 杂物)同一叙事。
            <1280 不出现(右栏本身 xl 起才显示);纯装饰,aria-hidden + pointer-events-none。 */}
        <div className="mt-5 flex items-end justify-end gap-2.5 pe-3">
          <DeskDoodle name="cup" size={30} seed="desk-cup" rotate={-6} />
          <DeskDoodle name="sparkle" size={24} seed="desk-sparkle" rotate={14} />
        </div>
      </aside>
    </div>
  );
}


/** 列表区标题:露出当前视图的签头,与侧栏形成「抽出一册」的连续感。 */
function ListHeader({
  view,
  bookTitle,
  date,
}: {
  view: ListView;
  bookTitle?: string;
  /** 日期筛选(YYYY-MM-DD);有值时在标题后标出,避免用户忘记筛选还开着。 */
  date?: string;
}) {
  const label =
    bookTitle ??
    (view === "all" ? "全部" : view === "loose" ? "散页" : view === "archive" ? "归档" : "分册");
  const dateLabel = date ? `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8, 10))} 日` : "";
  return (
    <h2 className="font-body mb-3 shrink-0 text-lg font-semibold text-ink">
      {label}
      {dateLabel ? <span className="ms-2 text-[0.82rem] font-normal text-pencil-text">· {dateLabel}</span> : null}
    </h2>
  );
}

/** 取数据 + 三态分发。 */
async function WorkspaceContent({
  view,
  q,
  tag,
  date,
  page,
  bookTitle,
}: {
  view: ListView;
  q: string;
  tag: string;
  date: string;
  page: number;
  bookTitle?: string;
}) {
  const [{ notes, supplementNotes, page: resolvedPage, hasNext, error }, { tags }] = await Promise.all([
    loadWorkspaceNotes({ view, ...(q ? { q } : {}), ...(tag ? { tag } : {}), ...(date ? { date } : {}), page }),
    loadTopTags(),
  ]);
  const { books } = await loadBooks();
  if (error) {
    return <TimelineError message={error} />;
  }
  // 越界页(如删完数据后 URL 停在旧页码):回退到第一页。
  // 时间线是服务端组件,直接靠一次 router.replace 的 meta refresh 太重,
  // 这里由数据层把越界页返回为空;交给 TimelineEmpty 表达「没有笔记」即可。
  // 服务端没有命中、但本地补充检索命中时,列表照常渲染(补充结果自带标注)。
  if (notes.length === 0 && supplementNotes.length === 0) {
    // 空分册传 bookTitle,让空态说清「哪一册还是空的」;全部/散页/归档不传。
    // 日期筛选时传 date,空态说明「这一天没有」并给出清除入口(Phase 33)。
    return <TimelineEmpty query={q} bookTitle={bookTitle} view={view} date={date || null} />;
  }
  return (
    <TimelineList
      notes={notes}
      supplementNotes={supplementNotes}
      books={books}
      query={q || null}
      tag={tag || null}
      topTags={tags}
      page={resolvedPage}
      hasNext={hasNext}
    />
  );
}
