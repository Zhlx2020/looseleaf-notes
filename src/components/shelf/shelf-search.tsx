"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

/**
 * 列表顶部常驻搜索框(ia-spec §6)。
 *
 * - 范围随当前分册(view 参数不动,只更新 q)
 * - 200ms 防抖 → URL ?q= → 服务端 content.contains 过滤
 * - 前端不做过滤,只负责把词送给服务端;命中高亮在摘要渲染层
 */
export function ShelfSearch({ placeholder }: { placeholder?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = React.useState(params.get("q") ?? "");
  const timer = React.useRef<number | undefined>(undefined);

  const onChange = (v: string) => {
    setValue(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const sp = new URLSearchParams(params.toString());
      if (v.trim()) sp.set("q", v.trim());
      else sp.delete("q");
      router.push(`/?${sp.toString()}`);
    }, 200);
  };

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className={cn("relative flex items-center")}>
      <Icon name="search" size={16} className="pointer-events-none absolute start-3 text-pencil-text" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? "搜索笔记…"}
        aria-label="搜索笔记"
        className="font-body h-9 w-full rounded-sm border border-pencil-mark/45 bg-paper px-9 text-sm text-ink outline-none placeholder:text-pencil-text focus:border-pencil-mark"
      />
      {value ? (
        <button
          type="button"
          aria-label="清空搜索"
          onClick={() => onChange("")}
          className="absolute end-2 flex size-6 items-center justify-center rounded-sm text-pencil-text hover:bg-pencil-mark/15"
        >
          <span aria-hidden="true">×</span>
        </button>
      ) : null}
    </div>
  );
}

/** 命中高亮:把搜索词在摘要文本里的出现包上 <mark>。 */
export function HighlightMatches({ text, query }: { text: string; query: string | null }) {
  const words = (query ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || !text) return <>{text}</>;

  // case-fold 定位(官方 search-match.ts 思路):对每个词找所有出现位置,合并区间
  const fold = (s: string) => s.toLowerCase();
  const ranges: [number, number][] = [];
  const foldedText = fold(text);
  for (const w of words) {
    const fw = fold(w);
    let i = 0;
    while ((i = foldedText.indexOf(fw, i)) >= 0) {
      ranges.push([i, i + fw.length]);
      i += fw.length;
    }
  }
  if (ranges.length === 0) return <>{text}</>;
  ranges.sort((a, b) => a[0] - b[0]);

  const out: React.ReactNode[] = [];
  let pos = 0;
  let key = 0;
  for (const [start, end] of ranges) {
    if (start < pos) continue; // 与上一区间重叠,跳过
    if (start > pos) out.push(text.slice(pos, start));
    out.push(
      // 官方命中手法(Phase 9c C3):色块 → 手绘线(粗体 + 记号笔下划线)。
      <mark
        key={key++}
        className="bg-transparent font-bold underline decoration-marker decoration-2 underline-offset-2"
      >
        {text.slice(start, end)}
      </mark>,
    );
    pos = end;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}
