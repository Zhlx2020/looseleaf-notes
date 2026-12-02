"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * 笔记页的错误边界。
 *
 * 报错文案**不用手绘风**(CLAUDE.md §3.5):删除确认、错误提示必须严肃,
 * 手绘会让故障显得轻佻。这里连纸面都不铺,只留一个朴素的边框。
 */
export default function NoteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="ll-desk ll-note-desk flex min-h-dvh items-center justify-center px-4 py-10 sm:px-8">
      <div className="w-full max-w-lg rounded-md border border-red/40 bg-paper px-6 py-6">
        <h1 className="text-lg leading-[1.7] font-semibold text-ink">这一页没读出来</h1>
        <p className="mt-2 text-sm leading-[1.7] text-pencil-text">
          连不上 Memos,或者这篇笔记暂时取不到。可以重试,也可以先回时间线。
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-sm border border-ink px-3 py-1.5 text-sm text-ink hover:bg-pencil-mark/10"
          >
            重试
          </button>
          <Link
            href="/"
            className="rounded-sm border border-line px-3 py-1.5 text-sm text-ink-soft hover:bg-pencil-mark/10"
          >
            回时间线
          </Link>
        </div>
      </div>
    </main>
  );
}
