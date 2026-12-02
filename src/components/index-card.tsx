"use client";

import * as React from "react";

import { Paper, type PaperProps } from "@/components/ui/paper";
import { cn } from "@/lib/utils";

/**
 * 索引卡 —— 时间线单条笔记的外壳。
 *
 * 风格宪法定位:这是**外壳层**,所以手绘描边、纸纹、歪斜都归它管;
 * 但它本身不写任何正文 —— 标题与摘要由调用方传进来,走正文层的字体栈。
 *
 * `index-card` 不在 Looseleaf 组件白名单里,但它是 `Paper` 的**stock**(纸纹预设),
 * 属于白名单组件 paper 的参数,不需要改 CLAUDE.md §3.3。
 */
export type IndexCardProps = Omit<PaperProps, "children"> & {
  children?: React.ReactNode;
};

function IndexCard({ className, children, seed, ...props }: IndexCardProps) {
  return (
    <Paper
      stock="index-card"
      rules="index"
      as="article"
      seed={seed}
      tilt={false}
      className={cn("relative", className)}
      {...props}
    >
      {children}
    </Paper>
  );
}

export { IndexCard };
