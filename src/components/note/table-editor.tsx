"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { Paper } from "@/components/ui/paper";
import { defaultTableRows } from "@/lib/markdown-tools";

/**
 * 表格网格编辑器(Phase 15)—— 用户永不手打竖线。
 *
 * 光标落在表格里(或点工具栏「表格」)时弹出:行列输入框、加/删行列、
 * 回车跳格、Esc 关闭;确认后由编辑器把矩阵格式化成列宽对齐的 GFM 写回源码。
 *
 * 手绘语言:外壳是 Paper(手绘裁切边),输入框保持朴素描边(§3.2-5
 * 禁止手绘输入框边框),表格结构与官方 Table 一致:表头一行、正文若干行。
 */

interface TableEditorProps {
  /** 触发按钮,用于定位与「点自己不算外部点击」。 */
  anchor: HTMLElement | null;
  /** rows[0] 是表头。 */
  initialRows: string[][];
  /** 已有表格 = 更新;否则 = 插入。 */
  mode: "insert" | "update";
  onApply: (rows: string[][]) => void;
  onClose: () => void;
}

type Cell = { r: number; c: number };

function normalize(rows: string[][]): string[][] {
  const base = rows.length > 0 ? rows : defaultTableRows();
  const cols = Math.max(1, ...base.map((r) => r.length));
  return base.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? ""));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function TableEditor({ anchor, initialRows, mode, onApply, onClose }: TableEditorProps) {
  const [rows, setRows] = React.useState<string[][]>(() => normalize(initialRows));
  const [pos, setPos] = React.useState({ left: 12, top: 12, ready: false });
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const cellRefs = React.useRef<(HTMLInputElement | null)[][]>([]);
  const pendingFocus = React.useRef<Cell | null>(null);

  const cols = rows[0]?.length ?? 1;
  const gridStyle = React.useMemo<React.CSSProperties>(
    () => ({ gridTemplateColumns: `repeat(${cols}, minmax(96px, 1fr)) 26px` }),
    [cols],
  );

  const setCell = (r: number, c: number) => (el: HTMLInputElement | null) => {
    if (!cellRefs.current[r]) cellRefs.current[r] = [];
    cellRefs.current[r][c] = el;
  };

  const focusCell = React.useCallback((r: number, c: number) => {
    const el = cellRefs.current[r]?.[c];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  // 增删行列后把焦点送到新格:状态更新完再聚焦,避免对空节点 focus。
  React.useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    focusCell(target.r, target.c);
  });

  // 首次聚焦第一格。必须等面板 visible 之后——hidden 元素无法聚焦,
  // 而定位是在另一个 layout effect 里测量后才置 ready 的。
  const didFocus = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!pos.ready || didFocus.current) return;
    didFocus.current = true;
    focusCell(0, 0);
  }, [pos.ready, focusCell]);

  React.useLayoutEffect(() => {
    if (!anchor) return;
    const update = () => {
      const a = anchor.getBoundingClientRect();
      const width = panelRef.current?.offsetWidth ?? 420;
      const height = panelRef.current?.offsetHeight ?? 320;
      setPos({
        left: clamp(a.left, 12, window.innerWidth - width - 12),
        top: clamp(a.bottom + 8, 12, window.innerHeight - height - 12),
        ready: true,
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchor]);

  React.useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.target instanceof Node && (panelRef.current?.contains(e.target) || anchor?.contains(e.target))) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  const updateCell = (r: number, c: number, value: string) => {
    setRows((current) =>
      current.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row)),
    );
  };

  const addRow = () => {
    pendingFocus.current = { r: rows.length, c: 0 };
    setRows((current) => [...current, Array.from({ length: cols }, () => "")]);
  };

  const addColumn = () => {
    pendingFocus.current = { r: 0, c: cols };
    setRows((current) => current.map((row) => [...row, ""]));
  };

  const removeRow = (r: number) => {
    if (rows.length <= 1) return;
    const next = rows.filter((_, ri) => ri !== r);
    pendingFocus.current = { r: Math.min(r, next.length - 1), c: 0 };
    setRows(next);
  };

  const removeColumn = (c: number) => {
    if (cols <= 1) return;
    pendingFocus.current = { r: 0, c: Math.min(c, cols - 2) };
    setRows((current) => current.map((row) => row.filter((_, ci) => ci !== c)));
  };

  /** 回车 / Tab 跳格,首尾循环。 */
  const moveFocus = (r: number, c: number, step: number) => {
    const total = rows.length * cols;
    if (total <= 0) return;
    const flat = (((r * cols + c + step) % total) + total) % total;
    focusCell(Math.floor(flat / cols), flat % cols);
  };

  const onCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onApply(rows);
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      moveFocus(r, c, e.shiftKey ? -1 : 1);
    }
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label={mode === "update" ? "编辑表格" : "插入表格"}
      className="ll-table-editor"
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? "visible" : "hidden" }}
    >
      <Paper stock="slip" tilt={false} rules="none" shadow="loose" seed="table-editor" className="p-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-body text-[15px] font-semibold text-ink">
            {mode === "update" ? "编辑表格" : "插入表格"}
          </h2>
          <p className="font-body text-[11px] text-pencil-text">第一行是表头 · 回车跳格 · Esc 关闭</p>
        </div>

        <div className="ll-table-editor-scroll overflow-x-auto">
          <div className="grid min-w-max gap-1.5" style={gridStyle}>
            {/* 列删除:每列一个极小的 ×,仅多列时出现 */}
            {cols > 1
              ? Array.from({ length: cols }, (_, c) => (
                  <button
                    key={`del-col-${c}`}
                    type="button"
                    aria-label={`删除第 ${c + 1} 列`}
                    title={`删除第 ${c + 1} 列`}
                    onClick={() => removeColumn(c)}
                    className="font-body h-4 justify-self-center rounded-sm px-1.5 text-[11px] leading-none text-pencil-text hover:bg-pencil-mark/15 hover:text-red"
                  >
                    ×
                  </button>
                ))
              : <span aria-hidden="true" className="h-4" />}
            <span aria-hidden="true" className="h-4" />

            {/* 表头 */}
            {rows[0].map((value, c) => (
              <input
                key={`head-${c}`}
                ref={setCell(0, c)}
                value={value}
                onChange={(e) => updateCell(0, c, e.target.value)}
                onKeyDown={(e) => onCellKeyDown(e, 0, c)}
                aria-label={`表头第 ${c + 1} 列`}
                placeholder="列名"
                className="font-body h-9 min-w-0 rounded-sm border border-line-soft bg-paper px-2 text-[13px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-pencil-text focus:border-pencil-mark"
              />
            ))}
            <span aria-hidden="true" />

            {/* 正文行 */}
            {rows.slice(1).map((row, ri) => {
              const r = ri + 1;
              return (
                <React.Fragment key={`row-${r}`}>
                  {row.map((value, c) => (
                    <input
                      key={`cell-${r}-${c}`}
                      ref={setCell(r, c)}
                      value={value}
                      onChange={(e) => updateCell(r, c, e.target.value)}
                      onKeyDown={(e) => onCellKeyDown(e, r, c)}
                      aria-label={`第 ${r + 1} 行第 ${c + 1} 列`}
                      placeholder="内容"
                      className="font-body h-9 min-w-0 rounded-sm border border-line-soft bg-paper px-2 text-[13px] text-ink outline-none placeholder:text-pencil-text focus:border-pencil-mark"
                    />
                  ))}
                  <button
                    type="button"
                    aria-label={`删除第 ${r + 1} 行`}
                    title={`删除第 ${r + 1} 行`}
                    onClick={() => removeRow(r)}
                    className="font-body h-9 justify-self-center rounded-sm px-1.5 text-sm leading-none text-pencil-text hover:bg-pencil-mark/15 hover:text-red"
                  >
                    ×
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" seed="table-editor-add-row" className="h-7 px-2.5 font-body text-xs" onClick={addRow}>
            + 行
          </Button>
          <Button type="button" variant="outline" size="sm" seed="table-editor-add-col" className="h-7 px-2.5 font-body text-xs" onClick={addColumn}>
            + 列
          </Button>

          <div className="ms-auto flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" seed="table-editor-cancel" className="h-7 px-2.5 font-body text-xs" onClick={onClose}>
              取消
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              seed="table-editor-apply"
              className="h-7 px-3 font-body text-xs"
              onClick={() => onApply(rows)}
            >
              {mode === "update" ? "更新表格" : "插入表格"}
            </Button>
          </div>
        </div>
      </Paper>
    </div>,
    document.body,
  );
}
