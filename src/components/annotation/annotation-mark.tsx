"use client";

import { Annotate, type AnnotateType } from "@/components/ui/annotate";
import { useMarkInk } from "@/hooks/use-mark-ink";
import type { Recipe } from "@/lib/ink/recipes";
import {
  BLEED_DEFAULT,
  ONE_LINE_POWER,
  circledRecipe,
  squareUp,
  type CircledParams,
} from "@/lib/ink/recipes/circled-ink";
import type { HighlightTone, LineParams, MarkPen } from "@/lib/ink/recipes/text-marks-ink";
import { markPen } from "@/lib/ink/recipes/text-marks-ink";
import { loopLines } from "@/lib/ink/shapes";
import type { MarkKind } from "@/lib/markdown/types";

/**
 * 一种批注 -> Looseleaf `Annotate` 的参数。
 *
 * 只做映射,不自己做手绘 —— 笔迹全部来自 vendored 的 ink 引擎,
 * 这样批注的形态和 Looseleaf 官方一致(CLAUDE.md §5.1)。
 *
 * 配色(全部走 CSS 变量,不硬编码):
 * - 高亮:`hi` 笔 = `--ll-hi`,只作背景,文字仍是墨色(§3.5)
 * - 圈注 / 下划线 / 删除线:`red` 笔 = `--ll-red`
 * - 涂鸦:`pencil` 笔 = `--ll-pencil`
 */
const TYPE_BY_KIND: Record<MarkKind, AnnotateType> = {
  highlight: "highlight",
  circle: "circle",
  underline: "underline",
  scribble: "scribble",
  strike: "strike-through",
};

const COLOR_BY_KIND: Record<MarkKind, HighlightTone | MarkPen> = {
  highlight: "yellow",
  circle: "red",
  underline: "red",
  scribble: "pencil",
  strike: "red",
};

/**
 * 圈注参数。与 `Annotate type="circle"` 的默认值一致(红色 felt 笔、regular)。
 * bleed 用 ink 引擎默认值(2),单行椭圆的形态因此与改动前完全相同。
 */
const CIRCLE_PARAMS = {
  shape: "circle",
  tone: "red",
  weight: "regular",
} as const satisfies Omit<CircledParams, keyof LineParams>;

/**
 * 逐行圈注用的 recipe。
 *
 * 单行(`n === 1`)直接委托给上游 `circledRecipe` —— 形态与改动前逐像素一致
 * (连 ink 的种子都一样:这里沿用同一个 `id` / `rev`,所以随机流不变)。
 *
 * 多行时才走自己的分支:上游单行椭圆的半径是 `宽/2 × 1.06 + …`,这个比例
 * 在 500–700px 的长行上会外扩 20px 以上,越到行首/行尾的相邻文字里。
 * 逐行圈注把水平半径收成「字形盒 + 4–6px」,只包住这一行的字;
 * 竖直半径与上游保持一致,手绘抖动靠 loopLines 的 drift 与笔画质感。
 */
const perLineCircledRecipe: Recipe<CircledParams> = {
  ...circledRecipe,
  draw(ink, { w, h }, p, ctx) {
    if (p.n <= 1) {
      circledRecipe.draw(ink, { w, h }, p, ctx);
      return;
    }

    const { pen, width } = markPen(p.tone, p.weight, p.fs);
    const top = p.base - p.cap;
    const bot = h - (p.ch - p.base - p.desc);
    const cx = w / 2;
    const cy = (top + bot) / 2;
    const th = (bot - top) / 2;
    // 每侧 4–6px(字形盒之外):base 5px + 笔画本身约 1.5px。
    const rx = w / 2 + Math.max(5, p.fs * 0.32);
    const ry = th * 1.18 + p.fs * 0.08 + BLEED_DEFAULT;
    const rng = ink.next("circled");
    const lines = squareUp(
      // loose: 0 关掉 loopLines 的随机倾斜 —— 长椭圆一旦倾斜,两端在竖直方向
      //   会甩出十几个像素(实测最宽的一行因此多探出 25px),不再是「贴着这一行」。
      // breathe / drift 也调小:整体半径的起伏会吃掉「包住字形」的那 4–6px。
      loopLines(rng, cx, cy, rx, ry, {
        breathe: 0.008,
        drift: rng.fork("d").range(0.003, 0.012),
        loose: 0,
      }),
      cx,
      cy,
      rx,
      ry,
      ONE_LINE_POWER,
    );
    ink.layer("rest", () => ink.lines(lines, pen, { width }));
  },
};

/**
 * 圈注 —— 多行时逐行各画一个椭圆(人手圈的自然形态)。
 *
 * 为什么不能直接用 `Annotate type="circle"`:
 * 上游 `Circled` 把 `mode` 固定成 `"box"`(见 vendored 的 `circled.tsx`),
 * `useMarkInk` 在 box 模式下会把宿主的全部行矩形合并成一个大盒子,
 * 于是跨行圈注被画成一个罩住整段、压到相邻行的大椭圆(Phase 3 FINDINGS §5.6)。
 *
 * 这里直接调用同一个测量 hook,只把 `mode` 换成 `"lines"`:
 * - 单行:1 个行矩形 -> 1 个椭圆,走上游 recipe,和原来一致;
 * - 多行:每行一个行矩形 -> 每行各画一个椭圆(`useMarkInk` 已按行合并
 *   同一行的碎片矩形,并过滤掉过小的碎片);
 * - 每个椭圆用 `${seed}:${i}` 作种子,行间抖动各不相同且刷新稳定。
 *
 * 存储格式不动(仍是 `<span data-annot="circle">`),只改渲染。
 */
function CircleMark({ seed, children }: { seed?: string; children?: React.ReactNode }) {
  const { hostRef, hostProps, nodes } = useMarkInk({
    recipe: perLineCircledRecipe,
    params: CIRCLE_PARAMS,
    kind: "circled",
    seed,
    mode: "lines",
    over: true,
    show: true,
  });

  return (
    <span
      data-slot="circled"
      data-shape="circle"
      ref={hostRef}
      {...hostProps}
      // 笔迹量出来之前用一圈铅笔色 outline 兜底(与 Circled 的默认行为一致),
      // 量出来之后交给 ink 笔迹,outline 撤掉。
      className="relative isolate outline-1 outline-offset-2 outline-pencil-mark data-[ink-ready]:not-focus-visible:outline-none"
    >
      {children}
      {nodes}
    </span>
  );
}

export interface AnnotationMarkProps {
  kind: MarkKind;
  /** 由 rehype 插件按文档顺序分配的种子 —— 同一篇笔记刷新后笔迹不变。 */
  seed?: string;
  children?: React.ReactNode;
}

/**
 * 批注层的唯一入口。
 *
 * 圈注自己实现(逐行画圈);其余批注交给 Looseleaf `Annotate`。
 * 整个模块是客户端边界:笔迹要在浏览器里测量行矩形才能画出来。
 */
export function AnnotationMark({ kind, seed, children }: AnnotationMarkProps) {
  if (kind === "circle") {
    return <CircleMark seed={seed}>{children}</CircleMark>;
  }
  return (
    <Annotate type={TYPE_BY_KIND[kind]} color={COLOR_BY_KIND[kind]} seed={seed}>
      {children}
    </Annotate>
  );
}
