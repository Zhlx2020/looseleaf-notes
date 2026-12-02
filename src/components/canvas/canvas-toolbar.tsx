"use client";

import * as React from "react";
import type { ToolName, Alignment } from "@usememos/canvas";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Kbd } from "@/components/ui/kbd";
import { Paper } from "@/components/ui/paper";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { CanvasAsset } from "@/lib/canvas/assets";
import { BRUSHES, FILL_MODES, PEN_COLORS, SIZE_STEPS, type BrushId, type BrushPreset, type FillMode } from "@/lib/canvas/theme";
import { cn } from "@/lib/utils";

/**
 * 画板工具条。
 *
 * 属于**外壳层**:按钮是手绘描边(Looseleaf Button),工具用 ink 图标 + 手绘字形的统一
 * icon 盒;中文功能文案只出现在 tooltip / aria-label(按风格宪法 §3.1 用系统中文字体)。
 *
 * 分组(左→右):工具 | 排列(组合/取消组合/左右/上下对齐/水平/垂直等距) | 素材库 | 笔刷 | 色板 | 粗细 | 撤销重做
 *
 * 快捷键(仅画板打开时生效,见 note-canvas.tsx 的全局 keydown):
 *   Space 平移 · B 笔 · E 橡皮 · R 框 · O 圆 · L 线 · A 箭 · T 字 · H 移 · 1-9 选色 · Ctrl+Z 撤销
 * 笔刷切换走点击 + tooltip(不占字母键,避免与引擎内置键冲突)。
 */

const labelStyle = { fontFamily: "var(--font-ui-stack)" } as const;

type ArrangeIconKind =
  | "group"
  | "ungroup"
  | "align-left"
  | "align-center"
  | "align-right"
  | "align-top"
  | "align-middle"
  | "align-bottom"
  | "distribute-h"
  | "distribute-v";

type ArrangeButton = {
  id: string;
  label: string;
  icon: ArrangeIconKind;
  key?: string;
  enabled: (s: ArrangeState) => boolean;
  /** 对齐按钮对应的引擎 Alignment;组合/等距按钮走各自的回调。 */
  alignment?: Alignment;
  distribution?: "horizontal" | "vertical";
  kind?: "group" | "ungroup";
};

const ARRANGE_BUTTONS: readonly ArrangeButton[] = [
  { id: "arrange-group", label: "组合", icon: "group", key: "Ctrl+G", enabled: (s) => s.canGroup, kind: "group" },
  { id: "arrange-ungroup", label: "取消组合", icon: "ungroup", key: "Ctrl+Shift+G", enabled: (s) => s.canUngroup, kind: "ungroup" },
  // 对齐图标:竖线/横线是基准边,小方块表示元素贴向该边或向中线聚拢。
  { id: "align-left", label: "左对齐", icon: "align-left", enabled: (s) => s.canAlign, alignment: "left" },
  { id: "align-center", label: "水平居中", icon: "align-center", enabled: (s) => s.canAlign, alignment: "center" },
  { id: "align-right", label: "右对齐", icon: "align-right", enabled: (s) => s.canAlign, alignment: "right" },
  { id: "align-top", label: "顶对齐", icon: "align-top", enabled: (s) => s.canAlign, alignment: "top" },
  { id: "align-middle", label: "垂直居中", icon: "align-middle", enabled: (s) => s.canAlign, alignment: "middle" },
  { id: "align-bottom", label: "底对齐", icon: "align-bottom", enabled: (s) => s.canAlign, alignment: "bottom" },
  { id: "arrange-h", label: "水平等距", icon: "distribute-h", enabled: (s) => s.canDistributeHorizontally, distribution: "horizontal" },
  { id: "arrange-v", label: "垂直等距", icon: "distribute-v", enabled: (s) => s.canDistributeVertically, distribution: "vertical" },
];

/** 排列命令图标:16px 网格 + currentColor 描边,与工具条里的 ink 图标同一视觉盒。 */
function ArrangeIcon({ kind }: { kind: ArrangeIconKind }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "pointer-events-none shrink-0",
    "aria-hidden": true,
    focusable: false,
  };

  return (
    <svg {...common}>
      {kind === "group" ? (
        <>
          <rect x="2.5" y="2.5" width="11" height="11" rx="1.4" />
          <rect x="6.3" y="6.3" width="3.4" height="3.4" rx="0.5" />
        </>
      ) : null}
      {kind === "ungroup" ? (
        <>
          <rect x="1.8" y="3" width="7" height="7" rx="1" />
          <rect x="7.2" y="6" width="7" height="7" rx="1" />
        </>
      ) : null}
      {kind === "align-left" || kind === "align-center" || kind === "align-right" ? (
        <>
          <path d={kind === "align-left" ? "M2.4 2V14" : kind === "align-center" ? "M8 2V14" : "M13.6 2V14"} />
          <rect x={kind === "align-left" ? "3.4" : kind === "align-center" ? "4.8" : "8"} y="4.6" width="4" height="2.8" rx="0.6" />
          <rect x={kind === "align-left" ? "3.4" : kind === "align-center" ? "2.4" : "5.8"} y="8.6" width="6.4" height="2.8" rx="0.6" />
        </>
      ) : null}
      {kind === "align-top" || kind === "align-middle" || kind === "align-bottom" ? (
        <>
          <path d={kind === "align-top" ? "M2 2.4H14" : kind === "align-middle" ? "M2 8H14" : "M2 13.6H14"} />
          <rect x="4.6" y={kind === "align-top" ? "3.4" : kind === "align-middle" ? "4.8" : "8"} width="2.8" height="4" rx="0.6" />
          <rect x="8.6" y={kind === "align-top" ? "3.4" : kind === "align-middle" ? "2.4" : "5.8"} width="2.8" height="6.4" rx="0.6" />
        </>
      ) : null}
      {kind === "distribute-h" || kind === "distribute-v" ? (
        <>
          <rect x={kind === "distribute-h" ? "1.8" : "6.5"} y={kind === "distribute-h" ? "6.6" : "1.8"} width="2.7" height="2.7" rx="0.5" />
          <rect x={kind === "distribute-h" ? "6.7" : "6.5"} y={kind === "distribute-h" ? "6.6" : "6.7"} width="2.7" height="2.7" rx="0.5" />
          <rect x={kind === "distribute-h" ? "11.6" : "6.5"} y={kind === "distribute-h" ? "6.6" : "11.6"} width="2.7" height="2.7" rx="0.5" />
          <path d={kind === "distribute-h" ? "M4.5 8H6.4M9.5 8H11.3" : "M8 4.6V6.4M8 9.6V11.4"} />
          <path d={kind === "distribute-h" ? "M5.7 6.8L4.5 8L5.7 9.2M10.4 6.8L11.6 8L10.4 9.2" : "M6.8 5.7L8 4.5L9.2 5.7M6.8 10.4L8 11.6L9.2 10.4"} />
        </>
      ) : null}
    </svg>
  );
}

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

export interface ArrangeState {
  itemCount: number;
  canGroup: boolean;
  canUngroup: boolean;
  canAlign: boolean;
  canDistributeHorizontally: boolean;
  canDistributeVertically: boolean;
}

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
  arrange: ArrangeState;
  assets: CanvasAsset[];
  assetOpen: boolean;
  assetName: string;
  assetError: string | null;
  onTool: (tool: ToolName) => void;
  onColor: (color: string) => void;
  onBrush: (brush: BrushId) => void;
  onSize: (sizeIdx: number) => void;
  onFillMode: (mode: FillMode) => void;
  onFillColor: (color: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onAlign: (alignment: Alignment) => void;
  onDistribute: (direction: "horizontal" | "vertical") => void;
  onAssetToggle: () => void;
  onAssetName: (name: string) => void;
  onAssetSave: () => void;
  onAssetInsert: (asset: CanvasAsset) => void;
  onAssetDelete: (id: string) => void;
}

/** 素材缩略图:只读元素快照,不参与画布几何计算。 */
function AssetThumb({ asset }: { asset: CanvasAsset }) {
  const live = asset.elements.filter((el) => !el.isDeleted && Number.isFinite(el.x) && Number.isFinite(el.y));
  if (live.length === 0) return <span aria-hidden="true" className="font-hand text-xl leading-none text-ink">✎</span>;

  const xs = live.flatMap((el) => [el.x, el.x + (Number.isFinite(el.width) ? el.width : 0)]);
  const ys = live.flatMap((el) => [el.y, el.y + (Number.isFinite(el.height) ? el.height : 0)]);
  const pad = 8;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(1, Math.max(...xs) - Math.min(...xs) + pad * 2);
  const h = Math.max(1, Math.max(...ys) - Math.min(...ys) + pad * 2);

  return (
    <svg
      aria-hidden="true"
      viewBox={`${minX} ${minY} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      className="size-11 shrink-0 rounded-[2px] border border-pencil-mark/30 bg-paper"
    >
      {live.map((el, i) => {
        const stroke = typeof el.strokeColor === "string" ? el.strokeColor : "#292723";
        const fill = typeof el.backgroundColor === "string" && el.backgroundColor !== "transparent" ? el.backgroundColor : "none";
        const common = { stroke, strokeWidth: Math.max(1, el.strokeWidth || 1), fill };
        if (el.type === "image") {
          const file = asset.files[(el as { fileId?: string }).fileId ?? ""];
          if (file?.dataURL?.startsWith("data:image/")) {
            return <image key={el.id ?? i} href={file.dataURL} x={el.x} y={el.y} width={el.width} height={el.height} />;
          }
        }
        if (el.type === "ellipse") {
          return <ellipse key={el.id ?? i} cx={el.x + el.width / 2} cy={el.y + el.height / 2} rx={el.width / 2} ry={el.height / 2} {...common} />;
        }
        if (el.type === "diamond") {
          return <polygon key={el.id ?? i} points={`${el.x + el.width / 2},${el.y} ${el.x + el.width},${el.y + el.height / 2} ${el.x + el.width / 2},${el.y + el.height} ${el.x},${el.y + el.height / 2}`} {...common} />;
        }
        if (el.type === "line" || el.type === "arrow") {
          const points = (el as { points?: [number, number][] }).points ?? [];
          const d = points.map((p, idx) => `${idx === 0 ? "M" : "L"}${el.x + p[0]} ${el.y + p[1]}`).join(" ");
          return <path key={el.id ?? i} d={d} fill="none" stroke={stroke} strokeWidth={common.strokeWidth} />;
        }
        if (el.type === "freedraw") {
          const points = (el as { points?: [number, number, number][] }).points ?? [];
          const d = points.map((p, idx) => `${idx === 0 ? "M" : "L"}${el.x + p[0]} ${el.y + p[1]}`).join(" ");
          return <path key={el.id ?? i} d={d} fill="none" stroke={stroke} strokeWidth={common.strokeWidth} />;
        }
        if (el.type === "text") {
          const text = typeof (el as { text?: unknown }).text === "string" ? (el as { text: string }).text.slice(0, 3) : "字";
          return <text key={el.id ?? i} x={el.x} y={el.y + (el.height || 16)} fontSize={Math.max(10, el.height || 16)} fill={stroke}>{text}</text>;
        }
        return <rect key={el.id ?? i} x={el.x} y={el.y} width={el.width} height={el.height} rx={Math.min(6, el.width / 8)} {...common} />;
      })}
    </svg>
  );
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
  arrange,
  assets,
  assetOpen,
  assetName,
  assetError,
  onTool,
  onColor,
  onBrush,
  onSize,
  onFillMode,
  onFillColor,
  onUndo,
  onRedo,
  onGroup,
  onUngroup,
  onAlign,
  onDistribute,
  onAssetToggle,
  onAssetName,
  onAssetSave,
  onAssetInsert,
  onAssetDelete,
}: CanvasToolbarProps) {
  return (
    <TooltipProvider delayDuration={450}>
      <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1.5">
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

        {/* 排列:全部走引擎的 alignSelection / groupSelection / ungroupSelection / distributeSelection,禁用态来自 getSelectionLayoutState */}
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="排列">
          {ARRANGE_BUTTONS.map((b) => {
            const disabled = !b.enabled(arrange);
            const action = b.kind === "group" ? onGroup
              : b.kind === "ungroup" ? onUngroup
              : b.alignment === "left" ? () => onAlign("left")
              : b.alignment === "center" ? () => onAlign("center")
              : b.alignment === "right" ? () => onAlign("right")
              : b.alignment === "top" ? () => onAlign("top")
              : b.alignment === "middle" ? () => onAlign("middle")
              : b.alignment === "bottom" ? () => onAlign("bottom")
              : b.distribution === "horizontal" ? () => onDistribute("horizontal")
              : () => onDistribute("vertical");
            const hint = b.key ? `${b.label}(${b.key})` : b.label;
            return (
              <Tooltip key={b.id}>
                <TooltipTrigger asChild>
                  <Button
                    id={b.id}
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={hint}
                    disabled={disabled}
                    style={labelStyle}
                    seed={b.id}
                    onClick={action}
                  >
                    <ArrangeIcon kind={b.icon} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" seed={`tooltip-${b.id}`}>
                  <span className="font-body">{b.label}</span>
                  {b.key ? <Kbd>{b.key}</Kbd> : null}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <Separator orientation="vertical" className="mx-0.5 h-6 self-center" />

        {/* 素材库:面板作为工具条的兄弟节点渲染,窄屏时浮在画布上方,不挤压按钮 */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              id="asset-library-toggle"
              type="button"
              size="icon-sm"
              variant={assetOpen ? "default" : "ghost"}
              aria-pressed={assetOpen}
              aria-label="素材库"
              style={labelStyle}
              seed="asset-library-toggle"
              onClick={onAssetToggle}
            >
              <Icon name="sticker" size={16} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" seed="tooltip-asset-library">
            <span className="font-body">素材库</span>
          </TooltipContent>
        </Tooltip>
        {assetOpen ? (
          <Paper
            id="asset-library-panel"
            stock="paper"
            rules="none"
            tilt={false}
            seed="asset-library-panel"
            className="absolute top-full right-2 z-(--ll-z-popover) mt-2 flex max-h-[min(62dvh,460px)] w-[min(20rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-sm border border-pencil-mark/30 shadow-lg"
          >
            <div className="border-b border-pencil-mark/20 px-3 py-2">
              <p className="font-body text-sm font-semibold text-ink">素材库</p>
              <p className="font-body text-[11px] text-pencil-text">保存在本机浏览器，不上传网络。</p>
            </div>
            <div className="flex items-center gap-2 border-b border-pencil-mark/20 px-3 py-2">
              <input
                id="asset-name-input"
                className="font-body min-w-0 flex-1 rounded-sm border border-pencil-mark/40 bg-paper px-2 py-1 text-xs text-ink outline-none focus:border-ink"
                placeholder="素材名称"
                aria-label="素材名称"
                value={assetName}
                onChange={(e) => onAssetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onAssetSave();
                }}
              />
              <Button
                id="asset-save"
                type="button"
                size="sm"
                variant="default"
                style={labelStyle}
                seed="asset-save"
                onClick={onAssetSave}
              >
                保存选中
              </Button>
            </div>
            {assetError ? (
              <p id="asset-error" className="font-body px-3 py-1 text-xs text-red" role="alert">{assetError}</p>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {assets.length === 0 ? (
                <p className="font-body px-2 py-6 text-center text-xs text-pencil-text">还没有素材，先选中几个图形再保存。</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {assets.map((asset) => (
                    <li
                      key={asset.id}
                      id={`asset-item-${asset.id}`}
                      className="flex items-center gap-2 rounded-sm border border-pencil-mark/25 bg-paper/80 p-2"
                    >
                      <AssetThumb asset={asset} />
                      <div className="min-w-0 flex-1">
                        <p className="font-body truncate text-xs font-semibold text-ink">{asset.name}</p>
                        <p className="font-body text-[10px] text-pencil-text">
                          {new Date(asset.createdAt).toLocaleString("zh-CN")} · {asset.elements.length} 个元素
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`插入素材 ${asset.name}`}
                        seed={`asset-insert-${asset.id}`}
                        onClick={() => onAssetInsert(asset)}
                      >
                        <Icon name="plus" size={14} />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`删除素材 ${asset.name}`}
                        seed={`asset-delete-${asset.id}`}
                        onClick={() => onAssetDelete(asset.id)}
                      >
                        <Icon name="x" size={14} />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Paper>
        ) : null}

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
