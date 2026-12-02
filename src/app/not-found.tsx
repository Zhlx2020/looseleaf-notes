import Link from "next/link";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Paper } from "@/components/ui/paper";

/** 找不到页面 —— 外壳层用纸,文字用系统中文字体栈。 */
export default function NotFound() {
  return (
    <main className="ll-desk flex min-h-dvh items-center justify-center px-4 py-10 sm:px-8">
      <Paper stock="paper" rules="none" tilt={false} seed="not-found" className="w-full max-w-lg">
        <Empty className="border py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon" pose="shrug" size={96} seed="not-found" />
            <EmptyTitle className="font-body text-2xl leading-[1.7] font-semibold text-ink">
              这一页不在
            </EmptyTitle>
            <EmptyDescription className="font-body text-[0.95rem] leading-[1.75] text-pencil-text">
              可能是被撕掉了,也可能从来没写过。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href="/"
              className="font-body text-sm text-ink-soft underline decoration-pencil-mark underline-offset-4 hover:text-ink"
            >
              ← 回到时间线
            </Link>
          </EmptyContent>
        </Empty>
      </Paper>
    </main>
  );
}
