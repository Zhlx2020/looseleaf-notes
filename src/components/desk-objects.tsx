"use client";

import * as React from "react";

import { clip, coffeeRing } from "@/lib/ink/paper/props";
import { PropSvg } from "@/lib/ink/paper/prop-svg";
import { dropShadow } from "@/lib/ink/paper/shadows";
import { useDensity, useInkSeed, useInkTier } from "@/lib/ink/react";
import { cn } from "@/lib/utils";

/**
 * 桌面角落的杂物 —— 官方 `DeskObjects` 的等价实现(Phase 19)。
 *
 * 只放两件:`["clips", "coffee"]` 里的**一枚回形针**和**一处咖啡渍**。
 * 纯粹是桌面层的装饰:aria-hidden、pointer-events-none、不参与任何交互;
 * 375 窄屏与 calm 密度、强制色彩、打印态都不出现(见 globals.css)。
 *
 * 笔迹走 `src/lib/ink/paper/props` 的 `clip` / `coffeeRing`,
 * 颜色全部是 `--ll-*` token,不在这里硬编码色值。
 *
 * 位置用 `fixed`:时间线比一屏长,物件若用 absolute 会被放到整页底部,
 * 首屏看不到;固定在视口四角才符合「桌上的东西」的隐喻。
 */
export function DeskObjects({
  seed: seedProp,
  className,
}: {
  seed?: string | number;
  className?: string;
}) {
  const seed = useInkSeed(seedProp);
  const tier = useInkTier();
  const calm = useDensity() === "calm";
  const art = React.useMemo(
    () => ({
      clip: clip(`${seed}:clip`, { height: 62, tone: "steel", tier, calm }),
      coffee: coffeeRing(`${seed}:coffee`, { radius: 64, tier, calm }),
    }),
    [seed, tier, calm],
  );

  return (
    <div
      data-slot="desk-objects"
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-(--ll-z-sheet) overflow-hidden calm:hidden max-sm:hidden",
        className,
      )}
    >
      {/* 一枚回形针:右侧、顶栏下方的桌面留白 */}
      <div data-object="clip" className="absolute end-5 top-[4.5rem] rotate-12">
        <PropSvg res={art.clip} kind="prop" className="block shrink-0" style={{ filter: dropShadow("prop") }} />
      </div>
      {/* 一处咖啡渍:右下角,像随手放过的杯子 */}
      <div data-object="coffee" className="absolute -bottom-12 -end-10 rotate-6">
        <PropSvg res={art.coffee} kind="prop" className="block shrink-0" />
      </div>
    </div>
  );
}
