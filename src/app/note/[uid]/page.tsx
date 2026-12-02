import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NoteContent } from "@/components/annotation/note-content";
import { loadAdjacent } from "@/components/note/adjacent";
import { CommentSection } from "@/components/note/comment-section";
import { extractHeadings } from "@/components/note/heading-slug";
import { NoteActions, NoteStatusSticker } from "@/components/note/note-actions";
import { NoteMetaRail, loadSameBookNotes } from "@/components/note/note-meta-rail";
import { NotePager } from "@/components/note/pager";
import { Toc } from "@/components/note/toc";
import { NoteMenu } from "@/components/shelf/note-menu";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { getSession } from "@/lib/auth/session";
import { MemosApiError, getMemo } from "@/lib/memos/client";
import { decodeMeta } from "@/lib/memos/meta";
import { stickerForMeta, stickerLabelForMeta } from "@/lib/memos/sticker-map";
import { splitNote, stripTitleLine } from "@/lib/memos/title";
import { loadBooks } from "@/lib/memos/workspace";

import "../note.css";

/**
 * 单条笔记页。
 *
 * 三层分区(风格宪法 §3.1):
 * - 外壳层:Paper(纸纹 / 投影 / 胶带)、Sticker(状态)、标题下的手绘分隔线
 * - 批注层:正文里被标记的片段,由 `NoteContent` 换成 Looseleaf 批注组件
 * - 正文层:标题文字、正文、时间戳、字数、标签 —— 系统中文字体栈,完全不做手绘
 *
 * 数据在服务端取,Memos 的 PAT 不出服务端(Phase 1 的 BFF 契约)。
 */
export default function NotePage({ params }: PageProps<"/note/[uid]">) {
  // overflow-x-clip:圈注的笔迹会探出文字盒几个像素,窄屏上会撑出横向滚动条。
  return (
    <main id="main" tabIndex={-1} className="ll-desk ll-note-desk min-h-dvh overflow-x-clip px-4 py-8 sm:px-8 outline-none">
      <div className="@container mx-auto w-full max-w-3xl">
        {/* 返回链接(Phase 14a):与顶栏导航同一套手绘语言 —— 墨线箭头 + ll-swipe 马克笔 hover。
            负外边距让文字光学校准到纸左缘,而不是被 hover 横扫的内边距顶进去。 */}
        <Link
          href="/"
          className="font-body -ms-2.5 inline-flex items-center gap-1.5 rounded-[3px_8px_4px_9px/8px_3px_9px_4px] px-2.5 py-1.5 text-sm font-bold text-ink-soft outline-offset-2 transition-colors duration-(--ll-dur-hover) ease-(--ll-ease-out) hover:ll-swipe hover:text-ink"
        >
          <Icon name="arrow-left" size={20} className="text-ink-you" />
          返回时间线
        </Link>
        <Suspense fallback={<NoteFallback />}>
          <NoteView params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function NoteView({ params }: { params: PageProps<"/note/[uid]">["params"] }) {
  const { uid } = await params;

  let memo;
  try {
    memo = await getMemo(uid);
  } catch (error) {
    if (error instanceof MemosApiError && error.code === 5) {
      notFound();
    }
    throw error;
  }

  const { meta, body } = decodeMeta(memo.content);
  const { title } = splitNote(body);
  // 第一行已经当标题渲染了,正文里不要再出现一遍。
  const rest = stripTitleLine(body);
  // 直接选中的官方目录贴纸优先;旧版语义状态仍按既有映射读取。
  const stickerName = stickerForMeta(meta);
  const stickerLabel = stickerLabelForMeta(meta);
  // 侧边索引:从正文 H2/H3 提取标题列表(SSR 阶段就有内容)。
  const headings = extractHeadings(rest);
  // 所属分册:菜单与左信息栏共用。散页 = space 为空。
  const spaceId = memo.space ? memo.space.replace(/^spaces\//, "") : null;
  // 三条装饰性数据并行取,任何一条失败都不阻塞正文:
  // - 上一篇 / 下一篇(任务 E)
  // - 分册列表(Phase 6「移至分册」菜单 + 左信息栏的分册名)
  // - 同一册最近三条(Phase 31 左信息栏)
  const [{ prev, next }, booksResult, relatedNotes, session] = await Promise.all([
    loadAdjacent(uid).catch(() => ({ prev: null, next: null })),
    loadBooks().catch(() => ({ books: [], loose: 0, error: null })),
    loadSameBookNotes(uid, memo.space || null).catch(() => []),
    getSession(),
  ]);
  const bookTitle = spaceId
    ? (booksResult.books.find((book) => book.id === spaceId)?.title ?? "未命名分册")
    : "散页";
  // 状态贴纸的编辑权(Phase 35):ADMIN 或作者本人。服务端判定后传下去,
  // 浏览器端只负责交互;真正的写权限仍由 Memos 按 session token 校验。
  const canManageSticker = Boolean(
    session && (session.user.role === "ADMIN" || memo.creator === session.user.name),
  );

  return (
    <div className="relative mt-6">
      {/* 桌面层两侧纸签(Phase 31):
          - 左:信息栏 —— 元信息 + 同一册最近笔记(实质导航,不是 TOC);
          - 右:本篇目录 —— 回到官方 On this page 的位置。
          两张纸签都 `absolute top-0 *-full`,对称挂在正文纸两侧留白里,不占正文列宽;
          正文纸仍在视口居中。只在视口 ≥1280px 显示 —— 判断的是视口两侧空间,不是
          容器宽度,所以用视口断点 `xl:`,不用容器查询 `@xl:`(详情页容器被 max-w-3xl
          压住,@xl 永不触发)。定位由两个组件各自持有,这里只传数据。 */}
      <NoteMetaRail
        noteId={uid}
        createTime={memo.createTime}
        charCount={countCharacters(body)}
        spaceId={spaceId}
        bookTitle={bookTitle}
        tags={memo.tags}
        related={relatedNotes}
      />
      <Toc headings={headings} />

      <Paper
        as="article"
        stock="paper"
        rules="none"
        tilt={false}
        tape="top"
        seed={`note-${uid}`}
        className="relative px-6 py-9 sm:px-10 sm:py-11"
      >
        {/* 外壳层:状态贴纸,只在宽屏出现,每屏最多一个(§3.3 数量纪律)。
            Phase 35:有权限时贴纸本身可点击,弹出官方 sticker-picker 换状态。 */}
        <NoteStatusSticker noteId={uid} stickerName={stickerName} stickerLabel={stickerLabel} canManage={canManageSticker} />

        <header className="relative">
          {/* 正文层:标题。Phase 13b B4:官方一级标题是干净的单色手写体 —— 去掉 ll-riso
              红橙套印重影(蓝字 + 橙影被读成「蓝红字」),也去掉标题下的手绘横线
              (官方一级标题不压线);只留一层极淡的马克笔垫底(note.css ll-marker-pad),
              中文标题的手绘感仍有一点装饰,但不再与官方形态冲突。 */}
          <h1 className="ll-note-title ll-marker-pad">
            <NoteContent content={title} seed={`${uid}:title`} inline />
          </h1>
          {/* 管理动作(Phase 6):右上角 ⋯ 菜单(compact,无 hover 图钉) */}
          <div className="absolute end-0 top-0">
            <NoteMenu
              noteId={uid}
              pinned={memo.pinned}
              spaceId={spaceId}
              archived={memo.state === "ARCHIVED"}
              books={booksResult.books}
              stickerStatus={stickerName}
              compact
            />
          </div>
        </header>

        {/* Phase 37:标题下的提取标签行删除 —— 它与正文里内联的 `#标签` 是同一批标签,
            重复展示;正文内联标签(已样式化)与时间线卡片页脚 chips 已足够。 */}

        {/* 正文层 + 批注层 */}
        <div className="ll-note-prose mt-6">
          <NoteContent content={rest} seed={uid} />
        </div>

        <NoteFooter createTime={memo.createTime} body={body} />

        {/* 操作区:画板 + 分享图(集成 Phase 4,不叠加贴纸/胶带)。
            Phase 18:去掉这里的 border-t —— 它会在页脚(时间·字数)下方再画一条横线,
            与页脚自己的上方 border-t 形成「双横线」。页脚只保留上方那一条。 */}
        <div className="mt-6 pt-4">
          <NoteActions noteId={uid} content={body} createTime={memo.createTime} />
        </div>
      </Paper>

      {/* 评论区(Phase 17):Memos 原生 replies。单独一张索引卡,不叠在正文纸里;
          独立 Suspense —— 评论读失败/慢不应拖住笔记正文。 */}
      <Suspense fallback={<CommentsFallback />}>
        <CommentSection noteId={uid} />
      </Suspense>

      {/* 上一篇 / 下一篇:在纸外(桌面层),虚线分隔线下方,不是卡片 */}
      <NotePager prev={prev} next={next} />
    </div>
  );
}

/** 页脚 —— 正文层,数字用等宽数字以便扫读(§3.2-7 禁止手绘数字)。 */
function NoteFooter({ createTime, body }: { createTime: string; body: string }) {
  const count = countCharacters(body);
  return (
    <footer className="mt-9 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line-soft pt-3 text-[0.78rem] text-pencil-text">
      <time className="ll-num" dateTime={createTime}>
        {formatStamp(createTime)}
      </time>
      <span aria-hidden="true">·</span>
      <span className="ll-num">{count} 字</span>
    </footer>
  );
}

function CommentsFallback() {
  return (
    <Paper
      as="div"
      stock="index-card"
      rules="none"
      tilt={false}
      seed="comments-loading"
      className="mt-6 px-5 py-5 sm:px-6"
    >
      <div className="h-5 w-16 rounded-sm bg-pencil-mark/25" />
      <div className="mt-4 h-4 w-2/3 rounded-sm bg-pencil-mark/15" />
      <div className="mt-2 h-4 w-1/2 rounded-sm bg-pencil-mark/15" />
      <p className="sr-only" role="status">
        正在翻到评论…
      </p>
    </Paper>
  );
}

function NoteFallback() {
  return (
    <Paper
      as="div"
      stock="paper"
      rules="none"
      tilt={false}
      seed="note-loading"
      className="mt-6 px-6 py-9 sm:px-10 sm:py-11"
    >
      <div className="h-7 w-1/2 rounded-sm bg-pencil-mark/25" />
      <div className="mt-5 h-4 w-full rounded-sm bg-pencil-mark/15" />
      <div className="mt-2 h-4 w-5/6 rounded-sm bg-pencil-mark/15" />
      <p className="sr-only" role="status">
        正在翻开这一页…
      </p>
    </Paper>
  );
}

/** `2026-11-30T07:47:43Z` -> `2026-11-30 15:47`(本地时区)。 */
function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 字数:剥掉批注标签与空白后按码点数(emoji 算一个)。 */
function countCharacters(markdown: string): number {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "");
  return [...text.replace(/\s+/g, "")].length;
}

