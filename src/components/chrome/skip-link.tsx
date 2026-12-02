import { cn } from "@/lib/utils";

/**
 * skip-link(Phase 11a S3,官方 `.dk-skip` 的等价实现):
 * 平时 sr-only,键盘 focus 时在左上角显现(纸色 + 马克笔横扫),跳到主内容。
 * 目标 `#main` 必须带 `tabIndex={-1}`,否则部分浏览器聚焦不生效。
 */
export function SkipLink({ target = "#main", label = "跳到主内容" }: { target?: string; label?: string }) {
  return (
    <a
      href={target}
      className={cn(
        "sr-only focus:not-sr-only",
        "focus:fixed focus:start-4 focus:top-3 focus:z-(--ll-z-splash)",
        "focus:ll-swipe focus:px-4 focus:py-2 focus:font-bold",
        "focus:shadow-lift focus:outline-none",
        "font-body no-underline",
      )}
    >
      {label}
    </a>
  );
}
