"use client";

import * as React from "react";
import type { ToolName } from "@usememos/canvas";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { BRUSHES, FILL_MODES, PEN_COLORS, SIZE_STEPS, type BrushId, type BrushPreset, type FillMode } from "@/lib/canvas/theme";
import { cn } from "@/lib/utils";

/**
 * 画板工具条。
 *
 * 属于**外壳层**:按钮是手绘描边(Looseleaf Button),工具用 ink 图标 + 手绘字形的统一
 * icon 盒;中文功能文案只出现在 tooltip / aria-label(按风格宪法 §3.1 用系统中文字体)。
 *
 * 分组(左→右):工具 | 笔刷(钢笔/马克笔/铅笔/毛笔) | 色板 | 粗细 | 撤销重做
 *
 * 快捷键(仅画板打开时生效,见 note-canvas.tsx 的全局 keydown):
 *   Space 平移 · B 笔 · E 橡皮 · R 框 · O 圆 · L 线 · A 箭 · T 字 · H 移 · 1-9 选色 · Ctrl+Z 撤销
 * 笔刷切换走点击 + tooltip(不占字母键,避免与引擎内置键冲突)。
 */

const labelStyle = { fontFamily: "var(--font-ui-stack)" } as const;

interface ToolDef {
  id: ToolName;
  label: string;
  hint: string;
  /** ink 图标名(在 src/lib/ink/art/icons 里)。缺省时用 glyph 字符。 */
  icon?: string;
  /** 无合适 ink 图标时的字形(渲染成与图标同尺寸的单字符)。 */
  glyph?: string;
  key?: string;
}

const TOOL_DEFS: readonly ToolDef[] = [
  { id: "select", label: "选", hint: "选择 / 移动", icon: "grip-vertical", key: "V" },
  { id: "pen", label: "笔", hint: "自由笔迹", icon: "pencil", key: "B" },
  { id: "eraser", label: "擦", hint: "橡皮", icon: "slash", key: "E" },
  { id: "rectangle", label: "框", hint: "矩形", icon: "square", key: "R" },
  { id: "ellipse", label: "圆", hint: "椭圆", icon: "circle", key: "O" },
  { id: "line", label: "线", hint: "直线", icon: "minus", key: "L" },
  { id: "arrow", label: "箭", hint: "箭头", icon: "arrow-right", key: "A" },
  { id: "text", label: "字", hint: "文字", glyph: "T", key: "T" },
  { id: "hand", label: "移", hint: "平移画布", glyph: "✥", key: "H" },
];

export interface CanvasToolbarProps {
  tool: ToolName;
  color: string;
  /** 当前选中的笔刷 id。 */
  brush: BrushId;
  /** 当前粗细档(下标,对应 SIZE_STEPS)。 */
  sizeIdx: number;
  /** 图形填充模式(空心 / 实心)。 */
  fillMode: FillMode;
  /** 当前填充色(已解析实色)。 */
  fillColor: string;
  /** 解析后的 9 色笔实色(与画布绘制一致,顺序同 PEN_COLORS)。 */
  pens: string[];
  canUndo: boolean;
  canRedo: boolean;
  onTool: (tool: ToolName) => void;
  onColor: (color: string) => void;
  onBrush: (brush: BrushId) => void;
  onSize: (sizeIdx: number) => void;
  onFillMode: (mode: FillMode) => void;
  onFillColor: (color: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}

function ToolGlyph({ def }: { def: ToolDef }) {
  if (def.icon) return <Icon name={def.icon} size={16} />;
  return (
    <span aria-hidden="true" className="font-hand text-[15px] leading-none font-bold">
      {def.glyph}
    </span>
  );
}

/**
 * 笔刷预览:一段与笔种特征相符的短笔画。
 * 厚度 ∝ baseWidth、透明度 ∝ opacity、端形区分马克笔(平头)与毛笔(圆头);
 * 颜色用当前笔色(取自色板解析),不写死。
 */
function BrushSwatch({ brush, color, active }: { brush: BrushPreset; color: string; active: boolean }) {
  const h = Math.max(2, Math.min(8, 2 + brush.baseWidth * 1.4));
  const flat = brush.id === "marker";
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block", flat ? "rounded-[1px]" : "rounded-full")}
      style={{
        width: 20,
        height: h,
        backgroundColor: color,
        // 钢笔/毛笔是实墨;马克笔/铅笔是稀墨 —— 预览倍率比实际稍高,便于在 16px 盒里看清
        opacity: Math.max(0.42, Math.min(1, brush.opacity / 100 + (active ? 0.1 : 0))),
      }}
    />
  );
}

export function CanvasToolbar({
  tool,
  color,
  brush,
  sizeIdx,
  fillMode,
  fillColor,
  pens,
  canUndo,
  canRedo,
  onTool,
  onColor,
  onBrush,
  onSize,
  onFillMode,
  onFillColor,
  onUndo,
  onRedo,
}: CanvasToolbarProps) {
  return (
    <TooltipProvider delayDuration={450}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {/* 工具 */}
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="工具">
          {TOOL_DEFS.map((t) => {
            const active = tool === t.id;
            return (
              <Tooltip key={t.id}>
                <TooltipTrigger asChild>
                  <Button
                    id={`tool-${t.id}`}
                    type="button"
                    size="icon-sm"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    aria-label={`${t.hint}${t.key ? `(${t.key})` : ""}`}
                    style={labelStyle}
                    seed={`tool-${t.id}`}
                    onClick={() => onTool(t.id)}
                  >
                    <ToolGlyph def={t} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-${t.id}`}>
                  <span className="font-body">{t.hint}</span>
                  {t.key ? <Kbd>{t.key}</Kbd> : null}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 笔刷:钢笔 / 马克笔 / 铅笔 / 毛笔 */}
        <div className="flex items-center gap-1" role="group" aria-label="笔刷类型">
          {BRUSHES.map((b) => {
            const active = brush === b.id;
            return (
              <Tooltip key={b.id}>
                <TooltipTrigger asChild>
                  <Button
                    id={`brush-${b.id}`}
                    type="button"
                    size="icon-sm"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    aria-label={b.hint}
                    seed={`brush-${b.id}`}
                    onClick={() => onBrush(b.id)}
                  >
                    <BrushSwatch brush={b} color={color} active={active} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-brush-${b.id}`}>
                  <span className="font-body">{b.hint}</span>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 9 色笔 */}
        <div className="flex items-center gap-1" role="group" aria-label="笔色">
          {PEN_COLORS.map((c, i) => {
            const hex = pens[i] ?? c.fallback;
            const active = color.toLowerCase() === hex.toLowerCase();
            return (
              <Tooltip key={c.id}>
                <TooltipTrigger asChild>
                  <Button
                    id={`pen-${c.id}`}
                    type="button"
                    size="icon-sm"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    aria-label={`${c.label}色${i < 9 ? `(${i + 1})` : ""}`}
                    seed={`pen-${c.id}`}
                    onClick={() => onColor(hex)}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-3.5 rounded-full border border-pencil-mark/40")}
                      style={{ backgroundColor: hex, opacity: active ? 1 : 0.9 }}
                      data-pen-index={i}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-pen-${c.id}`}>
                  <span className="font-body">{c.label}色</span>
                  {i < 9 ? <Kbd>{i + 1}</Kbd> : null}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 粗细(对笔刷基底宽度的倍数) */}
        <div className="flex items-center gap-1" role="group" aria-label="笔触粗细">
          {SIZE_STEPS.map((w, i) => {
            const active = sizeIdx === i;
            return (
              <Tooltip key={w.label}>
                <TooltipTrigger asChild>
                  <Button
                    id={`size-${i}`}
                    type="button"
                    size="icon-sm"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    aria-label={`${w.label}线`}
                    style={labelStyle}
                    seed={`size-${i}`}
                    onClick={() => onSize(i)}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block rounded-full bg-current"
                      style={{ width: 3 + i * 3, height: 3 + i * 3 }}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-size-${i}`}>
                  <span className="font-body">{w.label}线</span>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 填充:空心 / 实心(仅作用于封闭图形)+ 实心时的填充色板(与描边同套 9 色) */}
        <div className="flex items-center gap-1" role="group" aria-label="图形填充">
          {FILL_MODES.map((m) => {
            const active = fillMode === m.id;
            const solid = m.id === "solid";
            return (
              <Tooltip key={m.id}>
                <TooltipTrigger asChild>
                  <Button
                    id={`fill-${m.id}`}
                    type="button"
                    size="icon-sm"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    aria-label={m.hint}
                    seed={`fill-${m.id}`}
                    onClick={() => onFillMode(m.id)}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-block size-3.5 rounded-[2px] border border-current"
                      style={solid ? { backgroundColor: fillColor } : { backgroundColor: "transparent" }}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-fill-${m.id}`}>
                  <span className="font-body">{m.hint}</span>
                </TooltipContent>
              </Tooltip>
            );
          })}

          {fillMode === "solid"
            ? PEN_COLORS.map((c, i) => {
                const hex = pens[i] ?? c.fallback;
                const active = fillColor.toLowerCase() === hex.toLowerCase();
                return (
                  <Tooltip key={`fill-swatch-${c.id}`}>
                    <TooltipTrigger asChild>
                      <Button
                        id={`fill-color-${c.id}`}
                        type="button"
                        size="icon-sm"
                        variant={active ? "default" : "ghost"}
                        aria-pressed={active}
                        aria-label={`填充${c.label}色`}
                        seed={`fill-color-${c.id}`}
                        onClick={() => onFillColor(hex)}
                      >
                        <span
                          aria-hidden="true"
                          className={cn("size-3 rounded-[2px] border border-pencil-mark/40")}
                          style={{ backgroundColor: hex, opacity: active ? 1 : 0.9 }}
                          data-fill-index={i}
                        />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" seed={`tooltip-fill-color-${c.id}`}>
                      <span className="font-body">填充{c.label}色</span>
                    </TooltipContent>
                  </Tooltip>
                );
              })
            : null}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 撤销 / 重做 */}
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="撤销(Ctrl+Z)"
                seed="undo"
                disabled={!canUndo}
                onClick={onUndo}
              >
                <Icon name="undo-2" size={16} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" seed="tooltip-undo">
              <span className="font-body">撤销</span>
              <Kbd>Ctrl</Kbd>
              <Kbd>Z</Kbd>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="重做(Ctrl+Shift+Z)"
                seed="redo"
                disabled={!canRedo}
                onClick={onRedo}
              >
                <Icon name="redo-2" size={16} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" seed="tooltip-redo">
              <span className="font-body">重做</span>
              <Kbd>Ctrl</Kbd>
              <Kbd>Shift</Kbd>
              <Kbd>Z</Kbd>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
}
