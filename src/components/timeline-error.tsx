"use client";

import * as React from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Paper } from "@/components/ui/paper";

/**
 * 错误状态 —— 取不到 Memos 时显示。
 *
 * 错误态分层(BRIEF 打磨项 3):
 * - 友好提示在上,不把内网地址 / fetch failed 直接拍给用户
 * - 技术细节收进可展开的「详情」
 * - 报错文案不用手绘风(CLAUDE.md §3.5):错误提示必须严肃
 */
export function TimelineError({ message }: { message: string }) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
      <Paper
        stock="paper"
        rules="none"
        tilt={false}
        className="w-full max-w-lg"
        seed="timeline-error"
      >
        <Empty className="border py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon" pose="oops" size={96} seed="timeline-error" />
            <EmptyTitle className="font-body text-2xl leading-[1.7] font-semibold text-ink">
              纸拿不到
            </EmptyTitle>
            <EmptyDescription className="font-body text-[0.95rem] leading-[1.75] text-pencil-text">
              连不上笔记服务,时间线暂时读不出来。稍后再试,或者检查一下服务是否在运行。
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="font-body text-sm text-ink-soft underline decoration-pencil-mark underline-offset-4 hover:text-ink"
            >
              {open ? "收起详情" : "查看详情"}
            </button>

            {open ? (
              <div className="w-full rounded-sm border border-pencil-mark/30 bg-paper-shade/50 px-3 py-2 text-start">
                <code className="font-mono text-xs leading-relaxed text-pencil-text break-all">
                  {message || "未知错误"}
                </code>
              </div>
            ) : null}
          </EmptyContent>
        </Empty>
      </Paper>
    </div>
  );
}
