"use client";

import { Doodle, type DoodleName } from "@/components/ui/doodle";
import { cn } from "@/lib/utils";

/**
 * 首页桌面的静态手绘涂鸦(Phase 55)—— 官方 `Doodle`,**不带动画**。
 *
 * Phase 51 这里用的是官方 `Boil` + `Doodle`:约 6fps 在几帧之间换种子重画,
 * 让线条像手绘动画那样轻微抖动。用户反馈「太闹」,Phase 55 把动画整体撤掉,
 * 只留静态涂鸦 —— **手绘感来自笔迹本身,不来自动**。
 * 官方 `Boil` 组件本身没删(vendored 上游代码不许改),只是首页不再用它。
 *
 * 纪律(风格宪法 §3.3 + 本轮任务约束):
 * - 只在桌面端(xl ≥1280)出现;窄屏桌面留白不足,不渲染;
 * - 单枚 ≤40px,总数 ≤3–4 枚,成组摆放 —— 不做「贴纸墙」;
 * - 纯装饰:`aria-hidden` + `pointer-events-none`,不参与交互、不抢焦点;
 * - 静止即静止 —— 没有定时器,`prefers-reduced-motion` 下行为完全一致;
 * - 颜色由 `Doodle` 内部走 `--ll-*` token,这里不硬编码色值;
 * - 用业务 id 当 seed:同一枚涂鸦刷新后形状不变。
 */
export function DeskDoodle({
  name,
  size = 32,
  seed,
  rotate,
  className,
}: {
  /** 官方涂鸦名(见 `src/lib/ink/art/doodles`)。 */
  name: DoodleName | (string & {});
  size?: number;
  /** 种子 —— 同一 seed 永远画出同一条线,刷新页面形状不跳。 */
  seed: string;
  /** 静态倾斜(度)。手绘感靠一点歪斜,不要多。 */
  rotate?: number;
  className?: string;
}) {
  return (
    <span
      data-slot="desk-doodle"
      data-doodle-name={name}
      aria-hidden="true"
      className={cn("pointer-events-none inline-flex leading-none", className)}
    >
      <Doodle name={name} size={size} seed={seed} rotate={rotate} />
    </span>
  );
}
