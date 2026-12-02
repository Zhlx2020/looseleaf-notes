"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Kbd } from "@/components/chrome/kbd";
import { Icon } from "@/components/ui/icon";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

/**
 * 上一篇 / 下一篇 —— 详情页纸面下方的 Related 链接式翻页(Phase 13b B2)。
 *
 * p9b 曾做成两张 Paper 索引卡,用户反馈与官网不符;这里对齐官方 `kit/Pager.tsx`
 * 的形态:虚线分隔线 + 左右两条「箭头 + 标签 + 键帽 + 标题」文字链接,回归轻量。
 * 与官方的差异只有两处,均为风格宪法的中文适配:
 * - 标题不用 font-script(拉丁手写体,中文 fallback 割裂,§3.1),用系统中文栈;
 * - 官方键帽是 [ / ],本项目按任务书用 J(上一篇)/ L(下一篇)。
 * 箭头是白名单 Icon(ink 引擎手绘箭头),官方 Arrow 组件未 vendor,同一笔迹体系。
 *
 * `adjacent.ts` 的相邻逻辑(倒序取前后条、缺省留空)完全不变。
 */

export interface AdjacentNote {
  id: string;
  title: string;
}

export interface NotePagerProps {
  /** 时间上更早的一条(「上一篇」),没有则为 null。 */
  prev: AdjacentNote | null;
  /** 时间上更新的一条(「下一篇」),没有则为 null。 */
  next: AdjacentNote | null;
}

/** 官方 Pager 同款键盘翻页:目标是可编辑元素或有对话框打开时不抢键。 */
function usePagerKeys(prev: AdjacentNote | null, next: AdjacentNote | null) {
  const router = useRouter();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.closest('[role="combobox"], [role="textbox"], [role="searchbox"], [role="spinbutton"]') !== null)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const to = event.key === "j" && prev ? `/note/${prev.id}` : event.key === "l" && next ? `/note/${next.id}` : undefined;
      if (!to) return;
      event.preventDefault();
      router.push(to);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prev, next, router]);
}

export function NotePager({ prev, next }: NotePagerProps) {
  usePagerKeys(prev, next);
  if (!prev && !next) return null;

  return (
    <nav aria-label="相邻笔记" className="mt-4">
      <Separator variant="dashed" seed="pager-rule" />
      <div className="mt-2 grid gap-1 sm:grid-cols-2">
        {prev ? <PagerItem note={prev} dir="prev" /> : null}
        {next ? <PagerItem note={next} dir="next" /> : null}
      </div>
    </nav>
  );
}

function PagerItem({ note, dir }: { note: AdjacentNote; dir: "prev" | "next" }) {
  const back = dir === "prev";
  return (
    <Link
      href={`/note/${note.id}`}
      rel={dir}
      data-dir={dir}
      aria-keyshortcuts={back ? "j" : "l"}
      className={cn(
        "group/pager flex min-w-0 items-center gap-3 px-2 py-2 outline-offset-2 hover:ll-swipe",
        back ? "text-start" : "flex-row-reverse text-end sm:col-start-2",
      )}
    >
      <Icon
        aria-hidden="true"
        name={back ? "arrow-left" : "arrow-right"}
        size={40}
        className={cn(
          // Icon 的 ui 笔迹吃 currentColor:官方箭头的 blue 在这里是标题同款 ink-you,
          // hover 时随 ll-swipe 一起变色。
          "shrink-0 text-ink-you transition-transform duration-(--ll-dur-hover) ease-(--ll-ease-settle)",
          back ? "group-hover/pager:-translate-x-1" : "group-hover/pager:translate-x-1",
        )}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn(
            "font-body flex items-center gap-1.5 text-xs text-ink-muted",
            back ? "" : "justify-end",
          )}
        >
          {back ? "上一篇" : "下一篇"}
          <Kbd aria-hidden="true" className="max-sm:hidden">
            {back ? "J" : "L"}
          </Kbd>
        </span>
        <span className="font-body truncate text-xl leading-tight font-bold text-ink-you">{note.title}</span>
      </span>
    </Link>
  );
}
