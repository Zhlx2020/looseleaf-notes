import Link from "next/link";

import { NoteContent } from "@/components/annotation/note-content";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Separator } from "@/components/ui/separator";
import { getSession } from "@/lib/auth/session";
import { MemosApiError, listMemos, listUsers } from "@/lib/memos/client";
import type { MemosMemo } from "@/lib/memos/types";

import { CommentForm } from "./comment-form";

/**
 * 详情页评论区(Phase 17)。
 *
 * 数据:Memos 原生 replies —— 评论 = 带 `parent` 的 memo。
 * 实测契约(scripts/probe-phase17*.py):
 * - 列表用 CEL `parent == 'memos/<id>'`(`?parent=` query 参数不存在);
 * - 评论按用户 JWT 以 **PROTECTED** 写入,所以服务端 PAT 能跨用户读到;
 * - 默认按 create_time 倒序返回,这里在内存里翻成时间正序。
 *
 * 视觉:一张 index-card 纸(官方 Paper stock),评论之间用手绘虚线分隔;
 * 作者/时间/正文全走系统字体栈 —— 评论区属于正文层,不做手绘文字。
 */
export async function CommentSection({ noteId }: { noteId: string }) {
  const parentName = `memos/${noteId}`;
  const [session, result, authors] = await Promise.all([
    getSession(),
    listMemos({ filter: `parent == '${parentName}'`, pageSize: 100 })
      .then((r) => ({ memos: r.memos, error: null as string | null }))
      .catch((error: unknown) => ({
        memos: [] as MemosMemo[],
        error:
          error instanceof MemosApiError
            ? error.message
            : (error as Error).message,
      })),
    // creator -> displayName;失败就回退到 username,不让评论整块挂掉。
    listUsers()
      .then(
        (r) =>
          new Map(
            r.users.map((u) => [u.name, u.displayName || u.username]),
          ),
      )
      .catch(() => new Map<string, string>()),
  ]);

  // Memos 默认 create_time 倒序。按时间正序展示;同一秒创建的评论在默认
  // 结果里是「新的在前」,用原始下标翻转保证最早那条仍在最上面。
  const comments = result.memos
    .map((memo, index) => ({ memo, index }))
    .sort(
      (a, b) =>
        a.memo.createTime.localeCompare(b.memo.createTime) ||
        b.index - a.index,
    )
    .map(({ memo }) => memo);
  const titleId = `comments-title-${noteId}`;

  return (
    <Paper
      as="section"
      aria-labelledby={titleId}
      stock="index-card"
      rules="none"
      tilt={false}
      shadow="loose"
      seed={`comments-${noteId}`}
      className="relative mt-6 px-5 py-5 sm:px-6 sm:py-6"
    >
      <header className="flex items-baseline gap-2">
        <h2 id={titleId} className="font-body text-lg font-semibold text-ink">
          评论
        </h2>
        <span className="ll-num text-xs text-pencil-text">{comments.length}</span>
      </header>

      {result.error ? (
        <p className="font-body mt-3 text-sm text-red" role="status">
          评论暂时读不出来:{result.error}
        </p>
      ) : comments.length === 0 ? (
        <p className="font-body mt-3 text-sm text-pencil-text">
          还没有人留言。
        </p>
      ) : (
        <ul className="mt-3 flex flex-col">
          {comments.map((comment, index) => (
            <li key={comment.name}>
              {index > 0 ? (
                <Separator
                  variant="dashed"
                  seed={`comment-rule-${comment.name}`}
                />
              ) : null}
              <CommentItem
                comment={comment}
                author={authors.get(comment.creator) ?? userName(comment.creator)}
              />
            </li>
          ))}
        </ul>
      )}

      {session ? (
        <CommentForm noteId={noteId} />
      ) : (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
          <p className="font-body text-sm text-ink-soft">
            登录后可以在这张笔记下留言。
          </p>
          <Button
            asChild
            variant="outline"
            size="sm"
            seed={`comment-signin-${noteId}`}
          >
            <Link href={`/signin?next=${encodeURIComponent(`/note/${noteId}`)}`}>
              <Icon name="log-in" size={15} />
              登录后评论
            </Link>
          </Button>
        </div>
      )}
    </Paper>
  );
}

function userName(creator: string | undefined): string {
  return creator?.replace(/^users\//, "") || "未知";
}

function CommentItem({ comment, author }: { comment: MemosMemo; author: string }) {
  const initial = Array.from(author)[0] ?? "?";
  const id = comment.name.split("/").pop() ?? comment.name;

  return (
    <article className="py-3">
      <header className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="font-body flex size-7 shrink-0 items-center justify-center rounded-full border border-line-soft bg-sticky-yellow text-[0.78rem] font-bold text-ink"
        >
          {initial}
        </span>
        <span className="font-body truncate text-sm font-semibold text-ink">
          {author}
        </span>
        <time
          className="ll-num ms-auto shrink-0 text-xs text-pencil-text"
          dateTime={comment.createTime}
        >
          {formatStamp(comment.createTime)}
        </time>
      </header>
      <div className="ll-note-prose mt-1.5 text-[0.95rem] leading-7">
        <NoteContent content={comment.content} seed={`comment-${id}`} />
      </div>
    </article>
  );
}

/** `2026-12-01T07:47:43Z` -> `2026-12-01 15:47`(本地时区,数字用等宽)。 */
function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
