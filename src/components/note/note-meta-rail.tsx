import type { ReactNode } from "react";
import Link from "next/link";

import { Fastener, Paper } from "@/components/ui/paper";
import { Separator } from "@/components/ui/separator";
import { listMemos } from "@/lib/memos/client";
import { decodeMeta } from "@/lib/memos/meta";
import { splitNote } from "@/lib/memos/title";

/**
 * 详情页左信息栏(Phase 31)。
 *
 * 用户澄清:左侧留白不是拿来放 TOC 的,TOC 回到官方右侧位置,左栏放**实质内容** ——
 * 一张平贴的纸卡:这一页的元信息 + 同一册最近三条笔记(可点跳转)。
 *
 * 布局对称于右 TOC:两者都是 `absolute top-0 *-full` 的桌面层纸签,只在 xl 显示,
 * 不占正文列宽;正文纸仍在视口居中(设计规格:纸宽 840 / 正文列 640)。
 *
 * 三层分区(风格宪法 §3.1):
 * - 外壳层 = Paper(slip 纸) + 一枚回形针(装饰,每屏固定件总数仍在 2–3 内);
 * - 正文层 = 时间 / 字数 / 分册 / 标签 / 相关笔记标题,系统字体栈、ll-num 数字,
 *   全部不做手绘(§3.2-2 / §3.2-7)。
 *
 * 数据:
 * - 元信息由 page.tsx 传入(创建时间 / 字数 / 分册 / 标签);
 * - 「同一册」= 同一 Memos Space 最近 3 条,散页则取 `space == null` 最近 3 条。
 *   过滤在 Memos 服务端做(CLAUDE.md §4),这里只多拉 5 条再剔掉当前篇。
 */

export interface RelatedNote {
  id: string;
  title: string;
  /** 服务端渲染的绝对日期(YYYY-MM-DD),不依赖 Date.now,避免 PPR 不稳定值。 */
  day: string;
}

/**
 * 同一分册的最近笔记(排除当前篇,最多 3 条)。
 *
 * `space` 传 Memos 的完整资源名(`spaces/<uuid>`)或 null(散页)。
 * 读取失败返回空数组 —— 信息栏不能拖垮正文。
 */
export async function loadSameBookNotes(noteId: string, space: string | null): Promise<RelatedNote[]> {
  const filter = space
    ? `parent == null && space == '${space}'`
    : "parent == null && space == null";
  try {
    const { memos } = await listMemos({ filter, orderBy: "create_time desc", pageSize: 5 });
    return memos
      .map((memo) => {
        const { body } = decodeMeta(memo.content);
        return {
          id: memo.name.split("/").pop() ?? "",
          title: splitNote(body).title,
          day: formatDay(memo.createTime),
        };
      })
      .filter((note) => note.id && note.id !== noteId)
      .slice(0, 3);
  } catch {
    return [];
  }
}

export interface NoteMetaRailProps {
  noteId: string;
  createTime: string;
  charCount: number;
  /** Memos space 的 uuid;散页为 null。 */
  spaceId: string | null;
  /** 分册名;散页传「散页」。 */
  bookTitle: string;
  /** Memos 原始 tags(可能带 #)。 */
  tags: string[];
  related: RelatedNote[];
}

export function NoteMetaRail({
  noteId,
  createTime,
  charCount,
  spaceId,
  bookTitle,
  tags,
  related,
}: NoteMetaRailProps) {
  const bookHref = spaceId ? `/?view=${encodeURIComponent(spaceId)}` : "/?view=loose";

  return (
    <aside
      data-slot="note-meta-rail"
      aria-label="这篇笔记的信息"
      className="absolute top-0 right-full me-6 hidden w-52 xl:block"
    >
      {/* 需求②(2026-12-02):信息条**不**跟随页面滚动 —— 去掉 sticky,纸签随正文一起滚走。
          容器保持 `self-start` + 与正文纸顶对齐(绝对定位 top-0),高度由内容决定(不再 h-full,
          那是给 sticky 留行程用的)。首页侧栏同一需求已按同款做法处理(shelf-sidebar-v2.tsx)。 */}
      <div className="self-start">
        <Paper
          as="div"
          stock="slip"
          rules="none"
          tilt={false}
          seed={`note-meta-${noteId}`}
          className="relative px-4 pt-5 pb-4"
        >
          {/* 外壳层装饰:回形针夹在纸角(scrap 风格,与时间线的 scrap 卡同一笔迹体系)。
              每屏固定件:正文纸胶带 + TOC 纸胶带 + 这一枚夹子 = 3,未超 §3.3 的 2–3。 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 -left-3 z-(--ll-z-prop)"
          >
            <Fastener kind="clip" seed={`note-meta-${noteId}:clip`} className="rotate-6" />
          </span>

          <p className="font-body text-xs font-semibold tracking-wider text-ink-muted">这一页</p>

          <dl className="font-body mt-3 flex flex-col gap-1.5 text-[0.78rem] leading-5">
            <MetaRow label="写于">
              <time className="ll-num" dateTime={createTime}>
                {formatStamp(createTime)}
              </time>
            </MetaRow>
            <MetaRow label="字数">
              <span className="ll-num">{charCount} 字</span>
            </MetaRow>
            <MetaRow label="分册">
              <Link href={bookHref} className="block truncate text-ink-you hover:ll-swipe hover:text-ink">
                {bookTitle}
              </Link>
            </MetaRow>
            {tags.length > 0 ? (
              <MetaRow label="标签">
                <span className="flex flex-wrap justify-end gap-x-1.5">
                  {tags.map((tag) => (
                    <TagLink key={tag} tag={tag} />
                  ))}
                </span>
              </MetaRow>
            ) : null}
          </dl>

          <Separator variant="dashed" seed={`note-meta-${noteId}:rule`} className="my-4" />

          <nav aria-label={`${bookTitle}里的最近笔记`}>
            <p className="font-body text-xs font-semibold tracking-wider text-ink-muted">同一册</p>
            {related.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-2.5">
                {related.map((note) => (
                  <li key={note.id}>
                    <Link
                      href={`/note/${note.id}`}
                      className="group/rail block rounded-[3px_8px_4px_9px/8px_3px_9px_4px] px-1 py-0.5 outline-offset-2 hover:ll-swipe"
                    >
                      <span className="font-body line-clamp-2 text-[0.82rem] leading-snug text-ink-you group-hover/rail:text-ink">
                        {note.title}
                      </span>
                      <time className="ll-num mt-0.5 block text-[0.72rem] text-pencil-text" dateTime={note.day}>
                        {note.day}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-body mt-2 text-[0.78rem] leading-5 text-pencil-text">
                这一册还没有别的笔记。
              </p>
            )}
          </nav>
        </Paper>
      </div>
    </aside>
  );
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="ms-auto min-w-0 text-end text-ink-soft">{children}</dd>
    </div>
  );
}

function TagLink({ tag }: { tag: string }) {
  const label = tag.replace(/^#/, "").trim();
  if (!label) return null;
  return (
    <Link href={`/?tag=${encodeURIComponent(label)}`} className="text-ink-you hover:ll-swipe hover:text-ink">
      #{label}
    </Link>
  );
}

/** `2026-12-01T13:31:59Z` -> `2026-12-01 21:31`(本地时区)。 */
function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 相关笔记只用绝对日期,不参与「几分钟前」的相对时间计算。 */
function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
