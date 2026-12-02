"use client";

import * as React from "react";

import { Paper } from "@/components/ui/paper";
import { cn } from "@/lib/utils";
import type { TocHeading } from "./heading-slug";

/**
 * 侧边索引(On this page)—— 对齐官方 `Page.tsx` 的 `TableOfContents`。
 *
 * Phase 13b render ①:官方 TOC 是 **ll-link 蓝链 + 当前项 ll-swipe 黄底跟随滚动,
 * 点击平滑滚动到对应标题**。之前这里做成了「便签纸 + hover marker 线」,
 * 与官方不一致且锚定不可靠;现在回归官方形态:
 *
 * - **slip 纸**(stock="slip" + tape="corner" + 微倾斜),不是正文纸的 index-card;
 * - 链接是 `ll-link` 蓝字(`text-ink-you`),当前项 `aria-current="location"` 时
 *   `ll-swipe` 黄底横扫 + 加粗 + 墨色(官方 `dk-toc-link` 同款);
 * - 当前项判定用 **scroll + resize 驱动的测量**(官方 `useActiveHeading` 同款:
 *   取 `top <= 120` 的最后一个标题,而不是 IntersectionObserver —— 后者在
 *   目录项多、标题首尾都进视口时会把 active 钉死在第一条,导致「跟随」错乱);
 * - 点击 `scrollIntoView({ behavior: "smooth" })`,`history.replaceState` 同步 URL hash;
 *   同时立即 setActive,不等滚动测量回写(避免平滑滚动途中旧项仍高亮)。
 *
 * 中文适配(风格宪法 §3.1):官方标题用 `font-script text-xl` 拉丁手写体,这里换成
 * 系统中文字体栈 + `text-sm`,色/黄底/加粗全部照官方。目录文字是正文层信息,
 * 不做手绘(§3.1)。
 *
 * 客户端组件:需要 scroll 监听做高亮、scrollIntoView 做跳转。
 */

const SCROLL_PADDING = 120; // 官方 useActiveHeading 的 top 阈值(sticky 顶栏 + 留白)

/**
 * 当前所在章节(官方 useActiveHeading 同款):scroll/resize 驱动,取 `top <= 阈值`
 * 的最后一个标题。返回 [active, setActive],点击时由调用方立即 setActive。
 */
function useActiveHeading(ids: string[]): [string | null, (id: string) => void] {
  const [active, setActive] = React.useState<string | null>(null);
  const key = ids.join("|");

  React.useEffect(() => {
    const list = key ? key.split("|") : [];
    let frame = 0;

    const measure = () => {
      frame = 0;
      let current: string | null = null;
      let measured = false;
      for (const id of list) {
        const box = document.getElementById(id)?.getBoundingClientRect();
        if (!box) continue;
        if (box.width > 0 || box.height > 0) measured = true;
        if (box.top <= SCROLL_PADDING) current = id;
      }
      if (measured) setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [key]);

  return [active, setActive];
}

export interface TocProps {
  headings: TocHeading[];
}

export function Toc({ headings }: TocProps) {
  const ids = React.useMemo(() => headings.map((h) => h.id), [headings]);
  const [active, setActive] = useActiveHeading(ids);

  if (headings.length === 0) return null;

  return (
    <div
      data-slot="docs-toc"
      className={cn(
        // 定位由本组件独占(Phase 31):回到官方位置 —— 贴在正文纸**右侧**留白区,
        // `left-full` 让纸签左缘对齐正文纸右缘,`ms-6` 留一道缝。左栏让给信息卡
        // (note-meta-rail.tsx),两边对称。调用方只传 headings,不传定位 className。
        "dk-toc absolute top-0 left-full ms-6 hidden w-52 xl:block",
      )}
    >
      {/* 需求②(2026-12-02):目录纸签**不**跟随页面滚动 —— 去掉 sticky,随正文一起滚走。
          容器保持 `self-start` + 与正文纸顶对齐(绝对定位 top-0),高度由内容决定(不再 h-full,
          那是给 sticky 留行程用的)。当前项高亮仍由 scroll 测量驱动,只是纸签本体不动。
          与左栏信息条同款做法(shelf-sidebar-v2.tsx 是首页的同需求)。 */}
      <div className="self-start">
        <Paper
          as="nav"
          aria-label="本篇目录"
          stock="slip"
          tape="corner"
          tilt={1}
          rules="none"
          seed="note-toc"
          className="px-4 pt-5 pb-4"
        >
          <p className="font-body text-xs font-semibold tracking-wider text-ink-muted">
            本篇
          </p>
          <ul role="list" className="-mx-1 mt-2 flex max-h-[calc(100dvh-14rem)] flex-col overflow-y-auto px-1">
            {headings.map((h) => {
              const isActive = active === h.id;
              return (
                <li key={h.id} className={cn(h.level === 3 && "ps-3")}>
                  <a
                    href={`#${h.id}`}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "font-body block px-1.5 py-1 text-sm leading-tight text-ink-you",
                      "hover:ll-swipe hover:text-ink",
                      "aria-[current=location]:ll-swipe aria-[current=location]:font-bold aria-[current=location]:text-ink",
                    )}
                    onClick={(e) => {
                      e.preventDefault();
                      const el = document.getElementById(h.id);
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "start" });
                        history.replaceState(null, "", `#${h.id}`);
                        // 立即高亮,不等平滑滚动触发的下一次 scroll 测量回写。
                        setActive(h.id);
                      }
                    }}
                  >
                    {h.text}
                  </a>
                </li>
              );
            })}
          </ul>
        </Paper>
      </div>
    </div>
  );
}
