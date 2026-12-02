"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Canvas, type CanvasHandle, type Scene, type ToolName } from "@usememos/canvas/react";
import { createScene, drawingFileName, readScenePng, type Alignment, type SelectionLayoutState } from "@usememos/canvas";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import {
  BRUSHES,
  brushStrokeStyle,
  CANVAS_EXPORT_SCALE,
  canvasPaperTextureStyle,
  canvasThemeOf,
  exportedPaperPng,
  fillBackground,
  PEN_COLORS,
  resolveCanvasPalette,
  SIZE_STEPS,
  type BrushId,
  type CanvasPalette,
  type FillMode,
} from "@/lib/canvas/theme";
import { cn } from "@/lib/utils";
import { deleteAsset, insertAsset, listAssets, saveSelectionAsset, type CanvasAsset } from "@/lib/canvas/assets";
import { CanvasToolbar, type ArrangeState } from "./canvas-toolbar";

/**
 * 笔记画板 —— 自包含组件。
 *
 * 打开 / 关闭的入口、加载、保存都在内部完成;外部只需要:
 * ```tsx
 * <NoteCanvas noteId={note.id} />
 * ```
 *
 * 持久化链路:
 *   exportPng() → 浏览器端离屏合成纸纹(Phase 49)→ PNG 字节
 *   → POST /api/canvas/<id>(multipart,原始字节)→ Memos 附件上传 → PATCH memo.attachments
 * 重新打开时反向:取回 PNG 字节 → readScenePng() → setScene(),场景嵌在 PNG 里,所以可继续编辑。
 * 合成只改像素,场景块由 `writeScenePng()` 原样写回 —— 再编辑仍是矢量场景。
 *
 * 为什么走 Route Handler 而不是 Server Action:Next 16 的 RSC 序列化扛不住
 * 超长 base64 单参数(React #441 "Maximum array nesting exceeded"),
 * 一张 >1MiB 的画板 PNG 就会踩到。multipart 传原始字节,没有这层序列化。
 * 鉴权与 PAT 的边界不变(都在服务端,见 src/app/api/canvas/[uid]/route.ts)。
 *
 * 样式:入口按钮与面板边框属于外壳层(手绘);画布本身是用户内容,不叠加装饰。
 * 唯一的例外是 Phase 38 的**纸张肌理层**:它铺在画布之上、不参与指针事件,
 * 只负责让画布看起来是一张真纸(与全站 .ll-paper 的 fibre/cloud 同源纹理)。
 * Phase 46 把它调到肉眼可辨;Phase 49 把同一套参数用离屏合成写进导出位图,
 * 于是保存到笔记里的画板图与屏幕同观感(见 docs/phase46、docs/phase49 的 FINDINGS)。
 */

export interface NoteCanvasProps {
  /** memo id(不带 `memos/` 前缀)。 */
  noteId: string;
  /** 入口按钮文案。 */
  label?: string;
  className?: string;
  /** 由外部工具栏控制入口；此时不渲染组件自己的按钮。 */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 保存进行中回调，供外部工具栏禁用重复入口。 */
  onSavingChange?: (saving: boolean) => void;
  /** 保存成功后回调。 */
  onSaved?: () => void;
  /**
   * 画布挂载完成时回调,给出引擎句柄。
   * 集成方可以用它做外部工具栏、快捷键或自动化验收。
   */
  onReady?: (handle: CanvasHandle) => void;
}

const TOOLS: readonly ToolName[] = [
  "select",
  "pen",
  "eraser",
  "rectangle",
  "ellipse",
  "line",
  "arrow",
  "text",
  "hand",
];

type Phase = "loading" | "ready" | "error";
type Status = "idle" | "saving" | "error";
export function NoteCanvas({
  noteId,
  label = "画一笔",
  className,
  open: controlledOpen,
  onOpenChange,
  onSavingChange,
  onSaved,
  onReady,
}: NoteCanvasProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  const [palette, setPalette] = React.useState<CanvasPalette>(() => resolveCanvasPalette());
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [status, setStatus] = React.useState<Status>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [initialScene, setInitialScene] = React.useState<Scene | null>(null);
  const [dirty, setDirty] = React.useState(false);
  const [confirmClose, setConfirmClose] = React.useState(false);

  const [tool, setTool] = React.useState<ToolName>("pen");
  const [color, setColor] = React.useState<string>(() => resolveCanvasPalette().pens[0]);
  const [brushId, setBrushId] = React.useState<BrushId>("pen");
  const [sizeIdx, setSizeIdx] = React.useState<number>(1);
  const [fillMode, setFillMode] = React.useState<FillMode>("hollow");
  const [fillColor, setFillColor] = React.useState<string>(() => resolveCanvasPalette().pens[3]);
  const [canUndo, setCanUndo] = React.useState(false);
  const [canRedo, setCanRedo] = React.useState(false);
  const [spaceHeld, setSpaceHeld] = React.useState(false);
  const [layout, setLayout] = React.useState<SelectionLayoutState>({ itemCount: 0, canAlign: false, canDistributeHorizontally: false, canDistributeVertically: false });
  const [canUngroup, setCanUngroup] = React.useState(false);
  const [assets, setAssets] = React.useState<CanvasAsset[]>([]);
  const [assetOpen, setAssetOpen] = React.useState(false);
  const [assetName, setAssetName] = React.useState("");
  const [assetError, setAssetError] = React.useState<string | null>(null);

  const canvasRef = React.useRef<CanvasHandle>(null);
  const titleId = React.useId();

  const brush = BRUSHES.find((b) => b.id === brushId) ?? BRUSHES[0];
  const sizeMult = SIZE_STEPS[sizeIdx]?.value ?? 1;

  // 打开:先重置状态,再让下面的 effect 去取数据
  const openPanel = () => {
    const pal = resolveCanvasPalette();
    setPalette(pal);
    setColor(pal.pens[0]);
    setBrushId("pen");
    setSizeIdx(1);
    setFillMode("hollow");
    setFillColor(pal.pens[3]);
    setTool("pen");
    setPhase("loading");
    setStatus("idle");
    setError(null);
    setDirty(false);
    setConfirmClose(false);
    setInitialScene(null);
    setCanUndo(false);
    setCanRedo(false);
    setLayout({ itemCount: 0, canAlign: false, canDistributeHorizontally: false, canDistributeVertically: false });
    setCanUngroup(false);
    setAssetError(null);
    setAssetOpen(false);
    setOpen(true);
  };

  // 载入已有场景(所有 setState 都在 await 之后,避免同步级联渲染)
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const paper = palette.paper;

    (async () => {
      try {
        // 读回画板:GET 拿原始 PNG 字节(没有画过 → 404)。
        const res = await fetch(`/api/canvas/${noteId}`, { cache: "no-store" });
        let scene: Scene | null = null;
        if (res.ok) {
          const blob = await res.blob();
          const parsed = await readScenePng(blob);
          if (parsed.scene) scene = parsed.scene;
        } else if (res.status !== 404) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? "读取画板失败");
        }
        if (!scene) {
          // 新画:纸色取项目纸色,并打开引擎自带的手绘风格(线条带轻微抖动)
          scene = createScene(paper);
          scene.appState.handDrawn = true;
        }
        if (!cancelled) {
          setInitialScene(scene);
          setPhase("ready");
        }
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setPhase("error");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, noteId, palette.paper]);

  // 画布挂载后同步默认工具与笔色(纯命令式,不触发 React 状态更新)
  React.useEffect(() => {
    if (phase !== "ready") return;
    const handle = canvasRef.current;
    if (!handle) return;
    handle.setTool("pen");
    handle.setStyle({ ...brushStrokeStyle(brush, sizeMult, color), backgroundColor: fillBackground(fillMode, fillColor) });
    onReady?.(handle);
    // 只在挂载完成时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 画板级快捷键(仅画板打开且就绪时生效;弹层蒙版不在焦点链,不会误触):
  //   B 笔 · E 橡皮 · 1-9 选色 · Esc 关文字/清选区(引擎处理) · Space 平移(引擎处理)
  // 引擎自己已处理 v/p/e/r/o/d/a/l/t/h 与 Ctrl+Z/Ctrl+Y,这里只补齐 B/E 与数字选色,
  // 避免和引擎内置键冲突。target 是 INPUT/TEXTAREA/contentEditable 时跳过(文字编辑态)。
  React.useEffect(() => {
    if (!open || phase !== "ready") return;
    const pickTool = (t: ToolName) => {
      setTool(t);
      canvasRef.current?.setTool(t);
      canvasRef.current?.focus();
    };
    const pickColor = (c: string) => {
      setColor(c);
      canvasRef.current?.setStyle({ strokeColor: c });
      canvasRef.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      // 抓手提示跟着 Space 走(重复 keydown 不重复设)。引擎负责真正的平移。
      if (e.key === " " && !e.repeat) setSpaceHeld(true);
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        pickTool("pen");
        return;
      }
      if (key === "e") {
        e.preventDefault();
        pickTool("eraser");
        return;
      }

      const num = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      if (num >= 1 && num <= PEN_COLORS.length) {
        e.preventDefault();
        pickColor(palette.pens[num - 1]);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") setSpaceHeld(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKeyUp);
      setSpaceHeld(false);
    };
  }, [open, phase, palette.pens]);

  const syncHistory = () => {
    const handle = canvasRef.current;
    if (!handle) return;
    setCanUndo(handle.canUndo());
    setCanRedo(handle.canRedo());
    setLayout(handle.getSelectionLayoutState());
    setCanUngroup(selectedGroupId() !== null);
  };

  // 取消组合的可用态:引擎的 layout state 不直接报告“选中的是组”,
  // 这里按 Scene 的 groupIds(innermost→outermost)判断所选内容全部属于同一个组。
  const selectedGroupId = (): string | null => {
    const handle = canvasRef.current;
    if (!handle) return null;
    const ids = new Set(handle.getSelection());
    if (ids.size === 0) return null;
    const groups = handle.getScene().elements
      .filter((el) => ids.has(el.id) && !el.isDeleted)
      .map((el) => el.groupIds?.[el.groupIds.length - 1] ?? null);
    const group = groups[0];
    return group && groups.every((g) => g === group) ? group : null;
  };

  // 所有排列命令都先 commitText() 再调引擎 API,和引擎快捷键走同一条历史路径(一个 undo step)。
  const runArrange = (action: () => void) => {
    const handle = canvasRef.current;
    if (!handle) return;
    handle.commitText();
    action();
    handle.focus();
    syncHistory();
  };

  const refreshAssets = () => setAssets(listAssets());

  const toggleAssetLibrary = () => {
    setAssetOpen((open) => {
      if (!open) {
        refreshAssets();
        setAssetError(null);
      }
      return !open;
    });
  };

  const saveAsset = () => {
    const handle = canvasRef.current;
    if (!handle) return;
    handle.commitText();
    const selection = handle.getSelection();
    if (selection.length === 0) {
      setAssetError("请先在画布上选中要保存的元素。");
      return;
    }
    const saved = saveSelectionAsset(handle.getScene(), selection, assetName);
    if (!saved) {
      setAssetError("保存失败：浏览器存储空间不足或选中内容无效。");
      return;
    }
    setAssetName("");
    setAssetError(null);
    refreshAssets();
  };

  const insertAssetToCanvas = (asset: CanvasAsset) => {
    const handle = canvasRef.current;
    if (!handle) return;
    handle.commitText();
    const viewport = handle.getViewport();
    const host = handle as unknown as { root?: HTMLElement };
    const width = host.root?.clientWidth || 800;
    const height = host.root?.clientHeight || 600;
    const next = insertAsset(handle.getScene(), asset, {
      width,
      height,
      scrollX: viewport.scrollX,
      scrollY: viewport.scrollY,
      zoom: viewport.zoom,
    });
    if (!next) {
      setAssetError("插入失败：素材内容无效。");
      return;
    }
    handle.setScene(next.scene);
    handle.setSelection(next.ids);
    handle.focus();
    setAssetError(null);
    setDirty(true);
    syncHistory();
  };

  const removeAsset = (id: string) => {
    deleteAsset(id);
    refreshAssets();
  };

  const arrange: ArrangeState = {
    itemCount: layout.itemCount,
    canGroup: layout.itemCount >= 2,
    canUngroup,
    canAlign: layout.canAlign,
    canDistributeHorizontally: layout.canDistributeHorizontally,
    canDistributeVertically: layout.canDistributeVertically,
  };

  const close = () => {
    setOpen(false);
    setConfirmClose(false);
    setInitialScene(null);
    setDirty(false);
    setStatus("idle");
  };

  const requestClose = () => {
    if (status === "saving") return;
    const handle = canvasRef.current;
    if (dirty || handle?.isDirty()) {
      setConfirmClose(true);
      return;
    }
    close();
  };

  const save = async () => {
    const handle = canvasRef.current;
    if (!handle || status === "saving") return;
    setStatus("saving");
    onSavingChange?.(true);
    setError(null);
    try {
      handle.commitText();
      // 导出倍率显式传下去:纸纹合成按同一倍率铺瓦片,导出图与屏幕的纹理同尺度。
      const raw = await handle.exportPng({ scale: CANVAS_EXPORT_SCALE });
      // Phase 49:上传前在浏览器端把纸纹合成进导出位图(参数与屏幕叠层同源)。
      // 合成失败会原样返回 raw,不阻塞保存。
      const blob = await exportedPaperPng(raw, { tileScale: CANVAS_EXPORT_SCALE });
      // multipart 传原始字节:绕开 RSC 对超长 base64 单参数的限制(React #441)。
      const form = new FormData();
      form.set("file", blob, drawingFileName());
      const res = await fetch(`/api/canvas/${noteId}`, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "保存失败");
      handle.markSaved();
      setDirty(false);
      onSavingChange?.(false);
      onSaved?.();
      close();
    } catch (e) {
      onSavingChange?.(false);
      setStatus("error");
      setError((e as Error).message || "保存失败");
    }
  };

  const chooseTool = (t: ToolName) => {
    setTool(t);
    canvasRef.current?.setTool(t);
    // 焦点还给画布,让 Space 平移等画布级快捷键在点完工具后仍然生效。
    canvasRef.current?.focus();
  };

  const chooseColor = (c: string) => {
    setColor(c);
    canvasRef.current?.setStyle({ strokeColor: c });
    canvasRef.current?.focus();
  };

  // 笔刷 = 笔种特征(基底宽度 + 透明度),换笔刷时自动切回钢笔工具。
  const chooseBrush = (id: BrushId) => {
    const next = BRUSHES.find((b) => b.id === id) ?? BRUSHES[0];
    setBrushId(id);
    setTool("pen");
    const handle = canvasRef.current;
    handle?.setTool("pen");
    handle?.setStyle(brushStrokeStyle(next, sizeMult, color));
    handle?.focus();
  };

  const chooseSize = (idx: number) => {
    const mult = SIZE_STEPS[idx]?.value ?? 1;
    setSizeIdx(idx);
    canvasRef.current?.setStyle({ strokeWidth: brush.baseWidth * mult });
    canvasRef.current?.focus();
  };

  // 填充:只作用于封闭图形(矩形/椭圆/菱形),引擎原生支持。
  // setStyle({backgroundColor}) 对新建图形生效,对已选图形由引擎 applyStyle 回写。
  const chooseFillMode = (mode: FillMode) => {
    setFillMode(mode);
    canvasRef.current?.setStyle({ backgroundColor: fillBackground(mode, fillColor) });
    canvasRef.current?.focus();
  };

  const chooseFillColor = (c: string) => {
    setFillColor(c);
    // 点填充色即视为要用实心(否则点了看不出效果)
    setFillMode("solid");
    canvasRef.current?.setStyle({ backgroundColor: c });
    canvasRef.current?.focus();
  };

  const undo = () => {
    canvasRef.current?.undo();
    syncHistory();
  };

  const redo = () => {
    canvasRef.current?.redo();
    syncHistory();
  };

  const busy = status === "saving";

  return (
    <>
      {controlledOpen === undefined ? (
        <Button
          id="canvas-entry"
          type="button"
          variant="outline"
          size="sm"
          className={cn("gap-1.5", className)}
          style={{ fontFamily: "var(--font-ui-stack)" }}
          seed={`canvas-open-${noteId}`}
          onClick={openPanel}
        >
          <Icon name="pencil" size={15} />
          {label}
        </Button>
      ) : null}

      {/*
        必须用 portal 挂到 body:
        Looseleaf 的 Paper 带 `isolation: isolate`,会在自身建立层叠上下文 ——
        弹层若留在 Paper 里,z-index 再高也只在那个上下文里比较,
        会被后面 DOM 顺序的兄弟 Paper 盖住。portal 出去才真正压住整页。
      */}
      {open
        ? createPortal(
            <div
              className="fixed inset-0 z-(--ll-z-overlay) flex items-center justify-center p-3 sm:p-6"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
                <button
                  type="button"
                  className="absolute inset-0 cursor-default bg-desk/85 backdrop-blur-sm"
                  aria-label="关闭画板"
                  tabIndex={-1}
                  onClick={requestClose}
                />

                <Paper
                  stock="paper"
                  rules="none"
                  tilt={false}
                  seed={`canvas-${noteId}`}
                  className="relative flex h-[min(88dvh,780px)] w-full max-w-5xl flex-col overflow-hidden rounded-sm"
                >
                  {/* 头部 */}
                  <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 sm:px-5">
                    <h2 id={titleId} className="font-body text-base font-semibold text-ink">
                      画一笔
                    </h2>
                    <div className="flex items-center gap-1.5">
                      {status === "saving" ? (
                        <span className="font-body text-xs text-pencil-text" role="status">
                          保存中…
                        </span>
                      ) : null}
                      <Button
                        id="canvas-save"
                        type="button"
                        size="sm"
                        variant="default"
                        disabled={busy || phase !== "ready"}
                        style={{ fontFamily: "var(--font-ui-stack)" }}
                        seed={`canvas-save-${noteId}`}
                        onClick={save}
                      >
                        <Icon name="save" size={15} />
                        存到笔记
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="关闭画板"
                        title="关闭"
                        seed="canvas-close"
                        disabled={busy}
                        onClick={requestClose}
                      >
                        <Icon name="x" size={16} />
                      </Button>
                    </div>
                  </div>

                  {/* 工具条 */}
                  <div className="relative border-b border-pencil-mark/20 px-4 pb-2 sm:px-5">
                    <CanvasToolbar
                      tool={tool}
                      color={color}
                      brush={brushId}
                      sizeIdx={sizeIdx}
                      fillMode={fillMode}
                      fillColor={fillColor}
                      pens={palette.pens}
                      canUndo={canUndo}
                      canRedo={canRedo}
                      arrange={arrange}
                      assets={assets}
                      assetOpen={assetOpen}
                      assetName={assetName}
                      assetError={assetError}
                      onTool={chooseTool}
                      onColor={chooseColor}
                      onBrush={chooseBrush}
                      onSize={chooseSize}
                      onFillMode={chooseFillMode}
                      onFillColor={chooseFillColor}
                      onUndo={undo}
                      onRedo={redo}
                      onGroup={() => runArrange(() => canvasRef.current?.groupSelection())}
                      onUngroup={() => runArrange(() => canvasRef.current?.ungroupSelection())}
                      onAlign={(alignment: Alignment) => runArrange(() => canvasRef.current?.alignSelection(alignment))}
                      onDistribute={(direction) => runArrange(() => canvasRef.current?.distributeSelection(direction))}
                      onAssetToggle={toggleAssetLibrary}
                      onAssetName={setAssetName}
                      onAssetSave={saveAsset}
                      onAssetInsert={insertAssetToCanvas}
                      onAssetDelete={removeAsset}
                    />
                  </div>

                  {/* 画布 */}
                  <div className="relative min-h-0 flex-1 p-3 sm:p-4">
                    {phase === "ready" && initialScene ? (
                      <div className="relative h-full w-full overflow-hidden rounded-sm border border-pencil-mark/40">
                        <Canvas
                          ref={canvasRef}
                          initialScene={initialScene}
                          theme={canvasThemeOf(palette)}
                          tools={TOOLS}
                          fontFamily={palette.fontFamily}
                          ariaLabel="手绘画板"
                          autoFocus
                          onChange={() => {
                            setDirty(true);
                            syncHistory();
                          }}
                          onSelectionChange={() => syncHistory()}
                          onToolChange={(t) => setTool(t)}
                          onError={(e) => {
                            setStatus("error");
                            setError(e.cause instanceof Error ? e.cause.message : "画板操作失败");
                          }}
                        />
                        {/* 纸张肌理(Phase 38/46/49/52):与全站 .ll-paper 同源的纸纹,
                            层组合与瓦片尺寸同笔记页纸面(fibre 240 + relief 192 + cloud 720),
                            不透明度与混合模式由 theme.ts 的 CANVAS_PAPER_TEXTURE 统一给出。
                            Phase 49 起,保存前会把同一套参数离屏合成进导出位图,
                            所以笔记里的画板图也带纸纹。
                            - pointer-events:none:不拦绘制/选中/平移
                            - mix-blend-mode:multiply:纹理只压暗纸面,墨线仍清晰 */}
                        <div
                          aria-hidden="true"
                          data-slot="canvas-paper-texture"
                          className="pointer-events-none absolute inset-0 z-(--ll-z-ink)"
                          style={canvasPaperTextureStyle()}
                        />
                        {/* Space 平移的抓手提示:引擎按下 Space 时把光标切成系统 grab,
                            这里用一小块纸签把「抓手 + 按住 Space 平移」画进项目手绘视觉里,
                            只在按住 Space 时出现,不挡交互(pointer-events:none)。 */}
                        <div
                          aria-hidden="true"
                          data-slot="canvas-pan-hint"
                          className={cn(
                            "pointer-events-none absolute right-2.5 bottom-2.5 z-(--ll-z-prop) flex items-center gap-1.5 rounded-sm border border-pencil-mark/30 bg-paper/95 px-2 py-1 shadow-sm transition-opacity duration-(--ll-dur-pop)",
                            spaceHeld ? "opacity-100" : "opacity-0",
                          )}
                        >
                          <Icon name="grip-vertical" size={13} className="text-pencil-text" />
                          <span className="font-body text-[11px] text-pencil-text">按住 Space 平移</span>
                        </div>
                      </div>
                    ) : null}

                    {phase === "loading" ? (
                      <div className="flex h-full items-center justify-center">
                        <p className="font-body text-sm text-pencil-text" role="status">
                          正在翻开画纸…
                        </p>
                      </div>
                    ) : null}

                    {phase === "error" ? (
                      <div className="flex h-full flex-col items-center justify-center gap-3">
                        {/* 错误文案不手绘(风格宪法 §3.5) */}
                        <p className="font-body text-sm text-red" role="alert">
                          {error ?? "画板加载失败"}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          style={{ fontFamily: "var(--font-ui-stack)" }}
                          onClick={close}
                        >
                          关闭
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  {/* 保存失败提示 */}
                  {status === "error" && phase === "ready" ? (
                    <div className="mx-4 mb-3 rounded-sm border border-red/40 bg-paper px-3 py-2 sm:mx-5">
                      <p className="font-body text-xs text-red" role="alert">
                        保存失败:{error}
                      </p>
                    </div>
                  ) : null}

                  {/* 未保存关闭确认 —— 危险操作,不用手绘风 */}
                  {confirmClose ? (
                    <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-pencil-mark/40 bg-slip px-3 py-2 sm:mx-5">
                      <p className="font-body text-xs text-ink-soft">有未保存的改动,关闭后会丢失。</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="font-body rounded-sm border border-pencil-mark/50 px-2.5 py-1 text-xs text-ink-soft hover:bg-paper-shade"
                          onClick={() => setConfirmClose(false)}
                        >
                          继续画
                        </button>
                        <button
                          type="button"
                          className="font-body rounded-sm bg-red px-2.5 py-1 text-xs text-paper hover:opacity-90"
                          onClick={close}
                        >
                          放弃改动
                        </button>
                      </div>
                    </div>
                  ) : null}
                </Paper>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
