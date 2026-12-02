"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Typewriter } from "@/components/ui/typewriter";

/**
 * 空态 —— 一条笔记都没有 / 搜索无命中 / 某个空分册。
 *
 * 规格(CLAUDE.md §3.11):一张已展开的空白卡,
 * 标题 24/34 + 提示 14/24 + 40px 强调色「写下第一张」。光标已在闪。
 *
 * Phase 13a 补丁:改用官方 `Empty` + `Mascot`(与 not-found / TimelineError 同一结构),
 * 手绘吉祥物承担空态插画,替代原来纯文字的空纸。三种空态各有自己的姿势:
 * 全空 = write(递上铅笔),空分册 = think(这一册还没想好),搜索无命中 = search(放大镜)。
 *
 * 「看看批注示例」打开本地只读样张(不写 Memos)。
 */
export function TimelineEmpty({
  query,
  bookTitle,
  view,
  date,
}: {
  query?: string | null;
  bookTitle?: string;
  /** 当前视图("all" | "loose" | "archive" | 分册 uuid)。 */
  view?: string;
  /** 日期筛选(YYYY-MM-DD,Phase 33)。 */
  date?: string | null;
}) {
  const params = useSearchParams();
  const searching = !!query;
  const dateFiltered = !searching && !!date;
  const emptyBook = !searching && !dateFiltered && !!bookTitle;
  const clearDateHref = (() => {
    const sp = new URLSearchParams(params.toString());
    sp.delete("date");
    sp.delete("page");
    const qs = sp.toString();
    return qs ? `/?${qs}` : "/";
  })();
  const dateLabel = date ? `${Number(date.slice(5, 7))} 月 ${Number(date.slice(8, 10))} 日` : "";
  // 分册上下文(Phase 23):与 NewNoteCard 同款逻辑 —— 分册视图里写下的新笔记
  // 创建时就落进该分册;全部 / 散页 / 归档不带 space。
  const isBook = !!view && view !== "all" && view !== "loose" && view !== "archive";
  const newHref = isBook
    ? `/note/new?sample=1&space=${encodeURIComponent(`spaces/${view}`)}`
    : "/note/new?sample=1";
  const seed = searching
    ? "timeline-empty-search"
    : dateFiltered
      ? "timeline-empty-date"
      : emptyBook
        ? "timeline-empty-book"
        : "timeline-empty";

  const heading = searching
    ? "没有匹配的笔记"
    : dateFiltered
      ? "这一天还没有笔记"
      : emptyBook
        ? `「${bookTitle}」还是空的`
        : "纸上还空着";
  const hint = searching
    ? `「${query}」没有出现在这个范围里,换个词试试,或写一张新的。`
    : dateFiltered
      ? `${dateLabel}还没有写过东西。换个日子,或再点一次日历上的这一天取消筛选。`
      : emptyBook
        ? "这一册还没收进任何笔记。先写一句,标题会自己长出来。"
        : "先写一句,标题会自己长出来。";
  const pose = searching ? "search" : emptyBook || dateFiltered ? "think" : "write";

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
      <Paper
        stock="paper"
        rules="none"
        tilt={false}
        className="relative w-full max-w-[35rem]"
        seed={seed}
      >
        <Empty className="py-10">
          <EmptyHeader>
            {/* 官方 Empty 的空态示例用 `EmptyMedia pose size={112}`(默认变体,不加 icon 底框):
                吉祥物本身是插画,不需要再套一层 44px 的图标方块。 */}
            <EmptyMedia pose={pose} size={112} seed={seed} />
            <EmptyTitle className="font-body flex items-center gap-1 text-2xl leading-[1.7] font-semibold text-ink">
              {/* Phase 38:空态标题用官方 Typewriter 逐字打出(中文按 grapheme 切分),
                  光标是组件自带的手绘短竖线,替代原来的 animate-pulse 静态竖线。
                  搜索 / 日期空态是功能态反馈,保持静止文字,不逐字重播。
                  字体在 inline style 里压回系统中文字体栈(§3.1:标题文字不手绘)。 */}
              {searching || dateFiltered ? (
                heading
              ) : (
                <Typewriter
                  text={heading}
                  speed={12}
                  delay={220}
                  seed={`timeline-empty-type-${seed}`}
                  style={{ fontFamily: "var(--font-ui-stack)" }}
                />
              )}
            </EmptyTitle>
            <EmptyDescription className="font-body text-[0.9375rem] leading-[1.45] text-ink-muted">
              {hint}
            </EmptyDescription>
            {/* 搜索空态引导(Phase 21):服务端 CEL 匹配源码字符串,跨批注边界的词
                本来会漏;现在补充检索会剥标签再翻最近 100 条。走到这里说明两条路径
                都没命中,提示换词。 */}
            {searching ? (
              <p className="font-body text-xs leading-[1.45] text-ink-muted">
                本地补充检索也翻过了最近 100 条,换个词试试。
              </p>
            ) : null}
          </EmptyHeader>

          <EmptyContent>
            {/* 日期筛选空态:不催「写下第一张」(今天写的笔记也不在该日期下),
                给一个明确的清除入口;日历上再点一次同一天同样有效。 */}
            {dateFiltered ? (
              <Link href={clearDateHref}>
                <Button
                  type="button"
                  size="lg"
                  variant="default"
                  className="h-10 px-6 text-[17px]"
                  seed="empty-clear-date"
                >
                  清除日期筛选
                </Button>
              </Link>
            ) : (
              <div className="flex flex-col items-center gap-3">
                <Link href={newHref}>
                  <Button
                    type="button"
                    size="lg"
                    variant="default"
                    className="h-10 px-6 text-[17px]"
                    seed="empty-write"
                  >
                    <Icon name="pencil" size={16} />
                    写下第一张
                  </Button>
                </Link>
                <Link
                  href="/note/sample"
                  className="font-body text-sm text-ink-soft underline decoration-pencil-mark underline-offset-4 hover:text-ink"
                >
                  看看批注示例
                </Link>
              </div>
            )}
          </EmptyContent>
        </Empty>
      </Paper>
    </div>
  );
}
