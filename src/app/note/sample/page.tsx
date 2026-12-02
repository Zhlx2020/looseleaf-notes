import type { Metadata } from "next";
import Link from "next/link";

import { NoteContent } from "@/components/annotation/note-content";
import { Paper } from "@/components/ui/paper";
import { Separator } from "@/components/ui/separator";
import { SAMPLE_NOTE } from "@/lib/sample-note";

import "../note.css";

export const metadata: Metadata = {
  title: "批注示例 —— 活页纸",
};

/**
 * 本地只读样张 —— 空状态「看看批注示例」打开,不写 Memos。
 * 与详情页同款排版,让用户先看到批注长什么样。
 */
export default function SamplePage() {
  return (
    <main className="ll-desk ll-note-desk min-h-dvh overflow-x-clip px-4 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/"
          className="font-body inline-flex items-center text-sm text-ink-soft underline decoration-pencil-mark underline-offset-4 hover:text-ink"
        >
          ← 返回时间线
        </Link>

        <Paper
          as="article"
          stock="paper"
          rules="none"
          tilt={false}
          tape="top"
          seed="sample-note"
          className="relative mt-6 px-6 py-9 sm:px-10 sm:py-11"
        >
          <header className="relative">
            <h1 className="ll-note-title ll-riso">
              <NoteContent content="批注是什么" seed="sample:title" inline />
            </h1>
            <Separator variant="pencil" seed="sample-title-rule" className="mt-4 opacity-60" />
          </header>

          <div className="ll-note-prose mt-6">
            <NoteContent content={SAMPLE_NOTE.replace(/^# .+\n/, "")} seed="sample" />
          </div>

          <p className="font-body mt-8 border-t border-line-soft pt-3 text-xs text-pencil-text">
            这是一张本地样张,不会写进你的笔记。点「写一张」就能自己动手。
          </p>
        </Paper>
      </div>
    </main>
  );
}
