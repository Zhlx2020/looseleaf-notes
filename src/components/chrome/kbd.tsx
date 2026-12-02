"use client";

export { Kbd, KbdGroup } from "@/components/ui/kbd";

/**
 * 手绘键帽(Phase 11a S2)—— 上游 `Kbd` 的统一出口,本项目的键帽都从这里取。
 * 键帽文字是拉丁/数字(Ctrl K、N、↑),按蓝图「数字/拉丁锚点可局部保留手写体」保留 `font-hand`。
 * 装饰性提示加 `aria-hidden`,真实快捷键用 `aria-keyshortcuts` 表达。
 */
