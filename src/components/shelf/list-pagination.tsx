"use client";

import { useSearchParams } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
} from "@/components/ui/pagination";
import { cn } from "@/lib/utils";

/**
 * 底部分页条(Phase 8 分页)。
 *
 * 服务端分页:每页 20 条,URL `?page=N` 与 `view/q/tag` 组合生效。
 * 只有一页时不显示(没有上一页也没有下一页)。无更多数据时下一页置灰。
 *
 * 外壳基于官方 vendor 的 `pagination` 组件(手绘 Button + Icon),
 * 保留原有 URL ?page=N 与服务端 hasNext 逻辑不变。
 */
export interface ListPaginationProps {
  /** 当前页码,从 1 开始。 */
  page: number;
  /** 是否有下一页。 */
  hasNext: boolean;
}

export function ListPagination({ page, hasNext }: ListPaginationProps) {
  const params = useSearchParams();
  if (page <= 1 && !hasNext) return null;

  const hrefFor = (next: number | null) => {
    if (next === null) return null;
    const sp = new URLSearchParams(params.toString());
    if (next <= 1) sp.delete("page");
    else sp.set("page", String(next));
    const qs = sp.toString();
    return `/?${qs}`;
  };

  const prev = page > 1 ? hrefFor(page - 1) : null;
  const next = hasNext ? hrefFor(page + 1) : null;

  // 禁用态(Phase 9c C4):置灰钮的「虚线感」改浅灰实线。
  // 官方 pagination 的箭头+文字结构不动;`aria-disabled` 由 Button 的
  // asChild 禁用逻辑自带。做法:隐藏手绘 disabled 层(虚线框),
  // 换成 CSS 实线描边;放开 pointer-events 让 `cursor-not-allowed` 可见
  // (点击仍被 Button 拦截,href 为空也不会跳转)。
  const disabledCls =
    "aria-disabled:pointer-events-auto aria-disabled:cursor-not-allowed aria-disabled:rounded-[4px] aria-disabled:border aria-disabled:border-pencil-mark/40 aria-disabled:[&>svg>g[data-layer=disabled]]:hidden";

  return (
    <Pagination aria-label="分页" className="mt-6 mb-2">
      <PaginationContent>
        <PaginationItem>
          <PaginationLink
            href={prev ?? undefined}
            disabled={prev === null}
            aria-label="上一页"
            size="default"
            className={cn("gap-1.5 px-3", prev === null && disabledCls)}
          >
            <Icon name="chevron-left" />
            上一页
          </PaginationLink>
        </PaginationItem>

        <PaginationItem>
          <span className="font-body ll-num flex h-9 items-center px-2 text-[0.86rem] text-pencil-text tabular-nums">
            第 {page} 页
          </span>
        </PaginationItem>

        <PaginationItem>
          <PaginationLink
            href={next ?? undefined}
            disabled={next === null}
            aria-label="下一页"
            size="default"
            className={cn("gap-1.5 px-3", next === null && disabledCls)}
          >
            下一页
            <Icon name="chevron-right" />
          </PaginationLink>
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
