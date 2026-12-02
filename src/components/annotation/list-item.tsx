"use client";

import * as React from "react";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

/**
 * GFM 列表项的阅读态渲染(Phase 13b render ②:要点符号换 ink 手绘圆点/对勾)。
 *
 * react-markdown 把 `ul` 渲染成 `<ul>`、`ol` 渲染成 `<ol>`,但 `li` 节点自身
 * 不携带「有序 / 无序」信息(信息在父元素 tagName 上)。这里用客户端组件包住
 * `li`,mount 后用「直接父元素是不是 ol」判定有序,再决定画手绘圆点还是手绘对勾。
 *
 * hydration 策略(与 TaskCheckbox 同理):
 * - SSR 与客户端首帧都先按「无序圆点」渲染(ordered=false),同构、零 mismatch;
 * - `useLayoutEffect` 在 paint 前把有序列表换成对勾 —— 无可见闪变。
 *
 * 要点符号是纯装饰(`aria-hidden`,读屏仍报出列表语义);文字是正文层,
 * 系统中文字体栈,不做手绘(§3.1)。GFM 任务列表 `- [ ]` 的 `li` 带
 * `task-list-item` class,它已有自己的手绘勾选框(TaskCheckbox),这里不再画
 * 要点符号,保持勾选框 flush-left。
 *
 * 要点符号颜色(Phase 50):对齐官方列表 marker 色 —— `--ll-marker`(#df6b3c 橙)。
 * Icon 的 `tone="ui"` 让笔迹走 `currentColor`(art-draw inkKey 'current'),再用
 * Tailwind `text-marker` utility(→ `--color-marker` → `--ll-marker`)着色;
 * 纸恒浅色(§3.6),橙点在浅纸与深色桌面下都清晰。
 */
export function ListItem({
  children,
  className,
  ...rest
}: React.ComponentProps<"li">) {
  const isTask = typeof className === "string" && className.includes("task-list-item");
  const ref = React.useRef<HTMLLIElement>(null);
  const [ordered, setOrdered] = React.useState(false);

  React.useLayoutEffect(() => {
    // 只看直接父元素,避免嵌套列表(ul 套在 ol 的 li 里)误判成有序。
    setOrdered(ref.current?.parentElement?.tagName === "OL");
  }, []);

  if (isTask) {
    return (
      <li ref={ref} className={className} {...rest}>
        {children}
      </li>
    );
  }

  return (
    <li ref={ref} className={cn("ll-list-item", className)} {...rest}>
      <span aria-hidden="true" className="ll-list-bullet">
        <Icon name={ordered ? "check" : "dot"} size={15} tone="ui" className="text-marker" />
      </span>
      {children}
    </li>
  );
}
