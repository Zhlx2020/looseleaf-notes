"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { NoteContent } from "@/components/annotation/note-content";
import { NoteCanvas } from "@/components/canvas/note-canvas";
import { CodeLanguagePicker } from "@/components/note/code-language-picker";
import { TableEditor } from "@/components/note/table-editor";
import { Button } from "@/components/ui/button";
import { Circled } from "@/components/ui/circled";
import { Icon } from "@/components/ui/icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  locateOccurrence,
  projectEditorText,
  visibleEditorSegments,
  type MarkKind,
} from "@/lib/editor-annot";
import {
  defaultTableRows,
  findGfmTable,
  insertChatBlock,
  insertCodeBlock,
  insertRule,
  insertTag,
  prefixLines,
  replaceGfmTable,
  toggleHeading,
  wrapAnnot,
  wrapBold,
  wrapItalic,
  type TextEdit,
} from "@/lib/markdown-tools";
import { applyTagComplete, completeTags, tagContext } from "@/components/note/tag-complete";
import { makeRng } from "@/lib/ink/rng";
import { SAMPLE_DRAFT } from "@/lib/sample-note";

/**
 * 编辑器 /note/new —— 零 HTML 原则(BRIEF-editor,最高优先级)。
 *
 * 用户只和按钮、选区、光标打交道,标签由应用写:
 * - 写入模式工具条:批注 ×5、B/I/H、列表/待办/引用、代码块/表格/插图/分隔线、#标签
 * - 选区包裹:用 textarea 的 selectionStart/End 精确包裹,`setRangeText`
 *   保持原生撤销栈(Ctrl/Cmd+Z 可用)
 * - 批注 toggle:同一类型重复包裹先解包
 * - 预览态纸签是第二路径(尽力而为的文本映射)
 *
 * 自动保存 400ms 防抖;保存成功盖「已保存」手绘章,不是系统 Toast。
 *
 * 任务 2 改造:
 * - 写入 tab = **分屏实时预览**:左可见文本 textarea(批注标签不占位)+ 右实时渲染(<1024px 折叠为纯文本)
 * - 「阅读」tab = 全宽阅读态
 * - overlay 与 textarea 共用可见投影,批注内容画 CSS 近似,源码坐标由 editor-annot 映射
 * - 纸签定位改用 tokenize 的批注区间(locateOccurrence 按比例选最近出现)
 */

type SaveState = "idle" | "saving" | "saved" | "error";
type EditorTab = "write" | "read";

const ANNOT_BUTTONS: { kind: MarkKind; label: string }[] = [
  { kind: "highlight", label: "高亮" },
  { kind: "circle", label: "圈注" },
  { kind: "underline", label: "下划线" },
  { kind: "strike", label: "删除线" },
  { kind: "scribble", label: "涂鸦" },
];

const SAVED_SEED = "editor-saved-stamp";
const SAVED_ROTATE = makeRng(SAVED_SEED).range(-9, -5);
const sampleDraft = () => SAMPLE_DRAFT;
const noSampleDraft = () => "";
const subscribeSample = (callback: () => void) => {
  const frame = requestAnimationFrame(callback);
  return () => cancelAnimationFrame(frame);
};

/**
 * 原生输入的源码回写。
 *
 * 折叠光标插入必须用 rawOffsets：可见末尾映射在最后一个闭标签之后。
 * 库里的 selectionEndOffsets 是给选区包裹用的，右边界会刻意停在闭标签前，
 * 若拿它做普通输入，会写到批注内部并把 `</span>` 留成可见字符。
 */
function replaceVisibleInput(
  raw: string,
  visibleStart: number,
  visibleEnd: number,
  inserted: string,
): { text: string; selStart: number; selEnd: number } {
  const projection = projectEditorText(raw);
  const start = Math.max(0, Math.min(projection.text.length, visibleStart));
  const end = Math.max(start, Math.min(projection.text.length, visibleEnd));
  const rawStart = projection.rawOffsets[start] ?? raw.length;
  const rawEnd = (start === end ? projection.rawOffsets[end] : projection.selectionEndOffsets[end]) ?? raw.length;
  const text = raw.slice(0, rawStart) + inserted + raw.slice(rawEnd);
  const caret = start + inserted.length;
  return { text, selStart: caret, selEnd: caret };
}

interface EditorProps {
  autofocus?: boolean;
}

/** 表格网格编辑器的打开态:锚点、模式、要替换的源码区间与初始矩阵。 */
interface TableDialogState {
  anchor: HTMLElement;
  mode: "insert" | "update";
  range: { selStart: number; selEnd: number };
  rows: string[][];
}

export function Editor({ autofocus = false }: EditorProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  // 分册上下文(Phase 15):从分册视图「写一张」进来时带 space=spaces/<uuid>。
  // 创建时必须把 space 一并交给 BFF —— POST 里 space 存在会联动 visibility=SPACE。
  const spaceParam = React.useMemo(() => {
    const raw = searchParams.get("space") ?? "";
    return /^spaces\/[A-Za-z0-9-]+$/.test(raw) ? raw : "";
  }, [searchParams]);
  const spaceView = spaceParam.replace(/^spaces\//, "");
  const [tab, setTab] = React.useState<EditorTab>("write");
  const initialContent = React.useSyncExternalStore(
    subscribeSample,
    () => !editId && new URLSearchParams(window.location.search).get("sample") === "1" ? sampleDraft() : "",
    noSampleDraft,
  );
  const [content, setContent] = React.useState(initialContent);
  const [save, setSave] = React.useState<SaveState>("idle");
  const [loading, setLoading] = React.useState(Boolean(editId));
  const [savedId, setSavedId] = React.useState<string | null>(null);
  const updateSavedId = (id: string | null) => {
    savedIdRef.current = id;
    setSavedId(id);
  };
  const [error, setError] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [languageAnchor, setLanguageAnchor] = React.useState<HTMLElement | null>(null);
  const [tableDialog, setTableDialog] = React.useState<TableDialogState | null>(null);
  const [canvasNoteId, setCanvasNoteId] = React.useState<string | null>(null);
  const [canvasSaving, setCanvasSaving] = React.useState(false);
  // # 标签补全(Phase 6):候选 = 最近笔记的已有标签
  const [tagCandidates, setTagCandidates] = React.useState<string[]>([]);
  const [tagSuggest, setTagSuggest] = React.useState<{ start: number; caret: number; options: string[] } | null>(null);

  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const mirrorInnerRef = React.useRef<HTMLDivElement | null>(null);
  const previewRef = React.useRef<HTMLDivElement | null>(null);
  // 滚动同步的 rAF 节流:同一帧只跑一次,caret 事件优先于 scroll 事件。
  const syncFrameRef = React.useRef<number | null>(null);
  const pendingSyncRef = React.useRef<"scroll" | "caret" | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [chit, setChit] = React.useState<{ x: number; y: number } | null>(null);
  const saveTimer = React.useRef<number | undefined>(undefined);
  // 工具栏点击会先把 textarea 的 DOM 选区收起来，在这里保留可见文本坐标。
  const selectionRef = React.useRef({ start: 0, end: 0 });
  const sourceRef = React.useRef(content);
  const savedIdRef = React.useRef<string | null>(null);
  const restoreSelectionRef = React.useRef<{ start: number; end: number } | null>(null);
  const updateContent = (next: string) => {
    sourceRef.current = next;
    setContent(next);
  };

  // 分屏实时预览的防抖内容(300ms)
  const [previewContent, setPreviewContent] = React.useState<string>(content);
  React.useEffect(() => {
    const t = window.setTimeout(() => setPreviewContent(content), 300);
    return () => window.clearTimeout(t);
  }, [content]);

  // overlay 与 textarea 都只画可见文本，标签零占位。
  const projection = React.useMemo(() => projectEditorText(content), [content]);
  const segments = React.useMemo(() => visibleEditorSegments(content), [content]);

  React.useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el && document.activeElement === el && restoreSelectionRef.current) {
      const target = restoreSelectionRef.current;
      el.setSelectionRange(target.start, target.end);
      restoreSelectionRef.current = null;
    }
    sourceRef.current = content;
  }, [content]);

  const rememberSelection = (target: HTMLTextAreaElement | React.SyntheticEvent<HTMLTextAreaElement>) => {
    const el = "currentTarget" in target ? target.currentTarget : target;
    selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
  };

  /** 可见文本的选区映射为源码选区，供 wrapAnnot / 标题 / 列表使用。 */
  const sourceSelection = () => {
    const el = textareaRef.current;
    const p = projectEditorText(sourceRef.current);
    const start = el?.selectionStart ?? 0;
    const end = el?.selectionEnd ?? 0;
    return {
      selStart: p.rawOffsets[start] ?? sourceRef.current.length,
      selEnd: p.selectionEndOffsets[end] ?? sourceRef.current.length,
    };
  };

  /** 上传完成后在原光标处插入图片段落；原生插入保留一条撤销记录。 */
  const insertVisible = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const { start, end } = selectionRef.current;
    const next = replaceVisibleInput(sourceRef.current, start, end, snippet);
    el.focus();
    el.setSelectionRange(start, end);
    document.execCommand("insertText", false, snippet);
    updateContent(next.text);
    scheduleSave(next.text);
    selectionRef.current = { start: next.selStart, end: next.selEnd };
    restoreSelectionRef.current = { start: next.selStart, end: next.selEnd };
    el.setSelectionRange(next.selStart, next.selEnd);
  };

  // 打开编辑器时拉一次常用标签做补全候选;失败不影响编辑
  React.useEffect(() => {
    let alive = true;
    fetch("/api/tags")
      .then((r) => (r.ok ? r.json() : { tags: [] }))
      .then((d: { tags?: { tag: string }[] }) => {
        if (alive) setTagCandidates((d.tags ?? []).map((t) => t.tag));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  /** 输入后检查是否处于 # 标签输入态,更新补全候选。 */
  const updateTagSuggest = (text: string, caret: number) => {
    const ctx = tagContext(text, caret);
    if (!ctx) {
      setTagSuggest(null);
      return;
    }
    const options = completeTags(tagCandidates, ctx.word);
    setTagSuggest(options.length > 0 ? { start: ctx.start, caret, options } : null);
  };

  const pickTag = (tag: string) => {
    if (!tagSuggest) return;
    const el = textareaRef.current;
    const { text: next, caret } = applyTagComplete(el?.value ?? "", tagSuggest.start, tagSuggest.caret, tag);
    if (el) {
      el.focus();
      el.setSelectionRange(tagSuggest.start, tagSuggest.caret);
      document.execCommand("insertText", false, tag);
    }
    updateContent(el?.value ?? next);
    scheduleSave(el?.value ?? next);
    setTagSuggest(null);
    el?.setSelectionRange(caret, caret);
  };

  // 示例通过 useSyncExternalStore 在 mount 后读 URL；SSR 快照为空。
  // useState 只在首次 render 取值,而 uSES 的客户端快照要等 mount 后的
  // 重新 render 才到达,所以示例必须按 initialContent 显式同步一次,
  // 否则 ?sample=1 预填失效。sourceRef 非空说明用户已开始写,不覆盖。
  React.useEffect(() => {
    if (!initialContent || sourceRef.current) return;
    updateContent(initialContent);
    setPreviewContent(initialContent);
  }, [initialContent]);
  // 自动聚焦
  React.useEffect(() => {
    if (autofocus) textareaRef.current?.focus();
  }, [autofocus]);

  // 「已保存」手绘章自动消失
  React.useEffect(() => {
    if (save !== "saved") return;
    const t = window.setTimeout(() => setSave("idle"), 1400);
    return () => window.clearTimeout(t);
  }, [save]);

  // 编辑已有笔记:先读回正文,完成前禁止写入和保存,避免空内容覆盖原稿。
  React.useEffect(() => {
    if (!editId) return;
    let alive = true;
    fetch(`/api/memos/${encodeURIComponent(editId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `读取笔记失败(HTTP ${res.status})`);
        if (!alive) return;
        updateSavedId(data.note.id);
        updateContent(data.note.content);
        setPreviewContent(data.note.content);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (!alive) return;
        setLoading(false);
        setSave("error");
        setError(err.message);
      });
    return () => {
      alive = false;
    };
  }, [editId]);

  /* ---------- 持久化 ---------- */

  const persist = React.useCallback(async (text: string) => {
    setSave("saving");
    setError(null);
    try {
      let res: Response;
      if (savedIdRef.current) {
        res = await fetch(`/api/memos/${savedIdRef.current}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
        });
      } else {
        res = await fetch("/api/memos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text, ...(spaceParam ? { space: spaceParam } : {}) }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `保存失败(HTTP ${res.status})`);
      updateSavedId(savedIdRef.current ?? data.note?.id ?? null);
      setSave("saved");
      return data.note?.id as string | undefined;
    } catch (e) {
      setSave("error");
      setError((e as Error).message);
      return undefined;
    }
  }, [spaceParam]);

  const scheduleSave = React.useCallback((text: string) => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => persist(text), 400);
  }, [persist]);

  /* ---------- 文本变换(选区包裹 / 插入) ---------- */

  /**
   * 应用一个 TextEdit 变换,用 execCommand 保持原生撤销栈(Ctrl/Cmd+Z 可用)。
   * `overrideSel` 用于预览态纸签回写:预览里的文字映射回源码区间后,这里显式给区间。
   */
  const applyEdit = (
    fn: (edit: TextEdit) => TextEdit,
    overrideSel?: { selStart: number; selEnd: number },
  ) => {
    const el = textareaRef.current;
    if (!el) return;
    const raw = sourceRef.current;
    const selection = overrideSel ?? sourceSelection();
    const edit: TextEdit = { text: raw, ...selection };
    const next = fn(edit);
    if (next.text === raw) {
      setChit(null);
      return;
    }

    const oldVisible = projectEditorText(raw);
    const nextVisible = projectEditorText(next.text);
    const visibleSelection = overrideSel
      ? { start: oldVisible.rawOffsets.indexOf(edit.selStart), end: oldVisible.rawOffsets.indexOf(edit.selEnd) }
      : { start: el.selectionStart, end: el.selectionEnd };
    selectionRef.current = visibleSelection;
    const oldPrefix = oldVisible.text.slice(0, visibleSelection.start);
    const oldSuffix = oldVisible.text.slice(visibleSelection.end);
    // 变换发生在选区周围。按可见前后缀确定原生替换范围，保持撤销栈。
    let start = 0;
    while (start < visibleSelection.start && oldPrefix[start] === nextVisible.text[start]) start++;
    let suffixLength = 0;
    while (
      suffixLength < oldSuffix.length &&
      suffixLength < nextVisible.text.length - start &&
      oldSuffix[oldSuffix.length - 1 - suffixLength] === nextVisible.text[nextVisible.text.length - 1 - suffixLength]
    ) {
      suffixLength++;
    }
    const end = oldVisible.text.length - suffixLength;
    const replacement = nextVisible.text.slice(start, nextVisible.text.length - suffixLength);

    el.focus();
    el.setSelectionRange(start, end);
    document.execCommand("insertText", false, replacement);
    updateContent(next.text);
    scheduleSave(next.text);
    const caretStart = nextVisible.rawOffsets.indexOf(next.selStart);
    const caretEnd = nextVisible.selectionEndOffsets.indexOf(next.selEnd);
    const visibleStart = Math.max(0, caretStart);
    const visibleEnd = Math.max(0, caretEnd);
    selectionRef.current = { start: visibleStart, end: visibleEnd };
    restoreSelectionRef.current = { start: visibleStart, end: visibleEnd };
    el.setSelectionRange(visibleStart, visibleEnd);
    setChit(null);
  };

  /* ---------- 表格网格编辑器(Phase 15) ---------- */

  /**
   * 光标在表格里 → 预先载入该表;否则在选区插入 3×3 骨架。
   * 区间与矩阵在此刻定住:弹层抢焦点后 textarea 的选区已经不可靠。
   */
  const openTableDialog = (anchor: HTMLElement) => {
    const raw = sourceRef.current;
    const sel = sourceSelection();
    const hit = findGfmTable(raw, sel.selStart);
    if (hit) {
      setTableDialog({ anchor, mode: "update", range: { selStart: hit.start, selEnd: hit.end }, rows: hit.rows });
    } else {
      setTableDialog({
        anchor,
        mode: "insert",
        range: { selStart: sel.selStart, selEnd: sel.selEnd },
        rows: defaultTableRows(3, 3),
      });
    }
  };

  /** 确认:格式化对齐 GFM 并写回源码(仍走 applyEdit,保留原生撤销栈)。 */
  const applyTable = (rows: string[][]) => {
    const dialog = tableDialog;
    if (!dialog) return;
    setTableDialog(null);
    applyEdit((edit) => replaceGfmTable(edit, dialog.range.selStart, dialog.range.selEnd, rows), dialog.range);
  };

  const closeTable = () => {
    setTableDialog(null);
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const { start, end } = selectionRef.current;
    el.setSelectionRange(start, end);
  };

  const onEdit = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    const raw = sourceRef.current;
    const previous = projectEditorText(raw).text;
    const visible = el.value;
    let start = 0;
    while (start < previous.length && start < visible.length && previous[start] === visible[start]) start++;
    let endPrevious = previous.length;
    let endVisible = visible.length;
    while (endPrevious > start && endVisible > start && previous[endPrevious - 1] === visible[endVisible - 1]) {
      endPrevious--;
      endVisible--;
    }
    const inserted = visible.slice(start, endVisible);
    const next = replaceVisibleInput(raw, start, endPrevious, inserted);
    updateContent(next.text);
    scheduleSave(next.text);
    updateTagSuggest(next.text, next.selStart);
    selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
    schedulePreviewSync("caret");
  };

  const onSaveNow = async () => {
    window.clearTimeout(saveTimer.current);
    const id = await persist(content);
    if (!id) return;
    if (editId) {
      router.replace(`/note/${id}`);
      return;
    }
    // 从分册视图进来:保存后回到该分册,让「写一张 → 保存 → 出现」闭环可见。
    if (spaceView) router.push(`/?view=${encodeURIComponent(spaceView)}`);
  };

  const onBack = () => {
    if (spaceView) {
      router.push(`/?view=${encodeURIComponent(spaceView)}`);
      return;
    }
    router.push(savedId ? `/note/${savedId}` : "/");
  };

  /* ---------- 插图与 Ctrl/Cmd+V 粘贴 ---------- */

  const uploadImage = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      let targetId = savedIdRef.current;
      if (!targetId) {
        window.clearTimeout(saveTimer.current);
        const res = await fetch("/api/memos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: sourceRef.current || "插图笔记", ...(spaceParam ? { space: spaceParam } : {}) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "先保存失败");
        targetId = data.note?.id ?? null;
        if (!targetId) throw new Error("保存未返回笔记 id");
        updateSavedId(targetId);
        setSave("saved");
      }

      // 插图走同源 Route Handler(multipart 原始字节)——Server Action 的 RSC
      // 序列化扛不住超长 base64 单参数(React #441)。
      const { uploadNoteImage } = await import("@/components/note/upload-image");
      const { filename, url } = await uploadNoteImage(targetId, file);
      insertVisible(`\n\n![${filename}](${url})\n\n`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const onPickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await uploadImage(file);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const image = [...e.clipboardData.items].find((item) => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (!image) return; // 纯文本与富文本保留浏览器默认粘贴
    e.preventDefault();
    rememberSelection(e.currentTarget);
    void uploadImage(image);
  };

  /* ---------- 画板：保存后服务端已追加引用，这里拉回同一正文 ---------- */

  const onCanvasSaved = async () => {
    if (!canvasNoteId) return;
    try {
      const res = await fetch(`/api/memos/${canvasNoteId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "读取画板引用失败");
      const next = data.note.content as string;
      updateContent(next);
      scheduleSave(next);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  /* ---------- 预览态纸签(第二路径,尽力而为映射) ---------- */

  const openChit = React.useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      setChit(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const anchor = range.commonAncestorContainer;
    const el = anchor instanceof Element ? anchor : anchor.parentElement;
    if (!el?.closest("[data-preview]")) {
      setChit(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setChit(null);
      return;
    }
    setChit({ x: rect.left + rect.width / 2, y: rect.bottom + 8 });
  }, []);

  React.useEffect(() => {
    const onSel = () => openChit();
    const onScroll = () => setChit(null);
    document.addEventListener("selectionchange", onSel);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [openChit]);

  /** 选区在预览容器里的比例位置,用于源码定位(替代 indexOf 首现近似)。 */
  const selectionFraction = (selection: Selection): number => {
    const range = selection.getRangeAt(0);
    const anchor = range.commonAncestorContainer;
    const el = anchor instanceof Element ? anchor : anchor.parentElement;
    const previewEl = el?.closest("[data-preview]");
    if (!(previewEl instanceof HTMLElement)) return 0.5;
    const full = previewEl.textContent ?? "";
    if (!full) return 0.5;
    const r = document.createRange();
    r.selectNodeContents(previewEl);
    r.setEnd(range.startContainer, range.startOffset);
    return r.toString().length / full.length;
  };

  const applyAnnotFromPreview = (kind: string) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const text = selection.toString();
    if (!text) return;

    const fraction = selectionFraction(selection);
    const hit = locateOccurrence(content, text, fraction);
    selection.removeAllRanges();
    setChit(null);
    setTab("write");
    if (!hit) return;

    applyEdit((e) => wrapAnnot(e, kind), { selStart: hit.start, selEnd: hit.end });
  };

  const onChitMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  React.useEffect(() => {
    if (!chit) return;
    const close = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(".ll-annot-chit")) return;
      setChit(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChit(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [chit]);

  /* ---------- overlay 滚动同步 ---------- */

  const syncMirrorScroll = React.useCallback(() => {
    const ta = textareaRef.current;
    const inner = mirrorInnerRef.current;
    if (ta && inner) {
      inner.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    }
  }, []);

  React.useLayoutEffect(() => {
    syncMirrorScroll();
  }, [content, tab, syncMirrorScroll]);

  /* ---------- 右栏预览滚动同步(Phase 30) ---------- */

  /**
   * 滚轮 / 拖动左栏 → 右栏按可滚高度同比例跟随:
   * textarea.scrollTop / 可滚总高 = preview.scrollTop / 可滚总高。
   * 只从 textarea 单向驱动 preview(preview 不监听 scroll),不会形成回环。
   */
  const syncPreviewByRatio = React.useCallback(() => {
    const ta = textareaRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return;
    const taMax = ta.scrollHeight - ta.clientHeight;
    const pvMax = pv.scrollHeight - pv.clientHeight;
    if (taMax <= 0 || pvMax <= 0) return;
    const ratio = Math.min(1, Math.max(0, ta.scrollTop / taMax));
    pv.scrollTop = ratio * pvMax;
  }, []);

  /**
   * 打字 / 光标移动 → 若光标对应的比例位置落在右栏可视区外,预览跟过去。
   * 用 selectionStart 之前的行数比例近似(不计自动换行),端点准确:
   * 文末 ratio=1 → 右栏滚到底。光标已在可视区内时不动,避免持续抖动。
   */
  const followCaretInPreview = React.useCallback(() => {
    const ta = textareaRef.current;
    const pv = previewRef.current;
    if (!ta || !pv) return;
    const pvMax = pv.scrollHeight - pv.clientHeight;
    if (pvMax <= 0) return;
    const value = ta.value;
    const caret = Math.min(ta.selectionStart ?? 0, value.length);
    let line = 0;
    for (let i = 0; i < caret; i++) if (value.charCodeAt(i) === 10) line++;
    const totalLines = value.length === 0 ? 1 : value.split("\n").length;
    const ratio = totalLines > 1 ? line / (totalLines - 1) : 0;
    // 映射到内容坐标(0 → 文首,scrollHeight → 文末),而不是 scrollTop 坐标:
    // 文末的 caret ratio=1 必须落在内容底部,否则视口差几十像素也会被判成「可见」。
    const target = ratio * pv.scrollHeight;
    const viewTop = pv.scrollTop;
    const viewBottom = viewTop + pv.clientHeight;
    if (target < viewTop + 16) {
      pv.scrollTop = Math.max(0, target - 24);
    } else if (target > viewBottom - 24) {
      pv.scrollTop = Math.min(pvMax, target - pv.clientHeight + 48);
    }
  }, []);

  /** rAF 节流:同一帧内只执行一次;caret 的跟随优先于 scroll 的比例映射。 */
  const schedulePreviewSync = (mode: "scroll" | "caret") => {
    pendingSyncRef.current = pendingSyncRef.current === "caret" ? "caret" : mode;
    if (syncFrameRef.current !== null) return;
    syncFrameRef.current = window.requestAnimationFrame(() => {
      syncFrameRef.current = null;
      const next = pendingSyncRef.current;
      pendingSyncRef.current = null;
      if (next === "caret") followCaretInPreview();
      else if (next === "scroll") syncPreviewByRatio();
    });
  };

  React.useEffect(
    () => () => {
      if (syncFrameRef.current !== null) window.cancelAnimationFrame(syncFrameRef.current);
    },
    [],
  );

  // 预览内容是 300ms 防抖的:内容落定后 scrollHeight 才更新,此时再校正一次,
  // 否则文末打字时右栏停在旧高度上、最后几行被盖住。切回写入 tab 也校正。
  React.useLayoutEffect(() => {
    if (tab !== "write") return;
    followCaretInPreview();
  }, [previewContent, tab, followCaretInPreview]);

  /** textarea 的选区事件:记录选区 + 让预览跟随光标。 */
  const onEditorSelection = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    rememberSelection(e);
    schedulePreviewSync("caret");
  };

  /* ---------- 工具栏 ---------- */

  const toolBtn = (key: string, label: string, onClick: () => void, disabled = false) => (
    <Button
      key={key}
      type="button"
      size="sm"
      variant="ghost"
      seed={`editor-tool-${key}`}
      onClick={onClick}
      onMouseDown={(e) => {
        if (textareaRef.current) rememberSelection(textareaRef.current);
        e.preventDefault();
      }}
      disabled={disabled || loading}
      title={label}
      aria-label={label}
      style={{ fontFamily: "var(--font-ui-stack)" }}
      className="h-7 shrink-0 gap-1 px-2 text-xs"
    >
      {label}
    </Button>
  );

  const renderToolbar = () => (
    <div className="ll-editor-toolbar mb-3 flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden border-b border-line-soft pb-2" role="toolbar" aria-label="编辑工具">
      <div className="flex shrink-0 items-center gap-1 pe-2">
        {ANNOT_BUTTONS.map((a) => toolBtn(`annot-${a.kind}`, a.label, () => applyEdit((e) => wrapAnnot(e, a.kind))))}
      </div>
      <span className="me-2 h-5 w-px shrink-0 bg-pencil-mark/30" aria-hidden="true" />
      <div className="flex shrink-0 items-center gap-1 pe-2">
        {toolBtn("bold", "B", () => applyEdit(wrapBold))}
        {toolBtn("italic", "I", () => applyEdit(wrapItalic))}
        {toolBtn("heading", "H", () => applyEdit(toggleHeading))}
      </div>
      <span className="me-2 h-5 w-px shrink-0 bg-pencil-mark/30" aria-hidden="true" />
      <div className="flex shrink-0 items-center gap-1 pe-2">
        {toolBtn("list", "列表", () => applyEdit((e) => prefixLines(e, "- ")))}
        {toolBtn("todo", "待办", () => applyEdit((e) => prefixLines(e, "- [ ] ")))}
        {toolBtn("quote", "引用", () => applyEdit((e) => prefixLines(e, "> ")))}
      </div>
      <span className="me-2 h-5 w-px shrink-0 bg-pencil-mark/30" aria-hidden="true" />
      <div className="flex shrink-0 items-center gap-1 pe-2">
        <button
          type="button"
          aria-label="代码块"
          title="代码块"
          aria-haspopup="dialog"
          aria-expanded={languageAnchor !== null}
          className="font-body flex h-7 shrink-0 items-center rounded-sm px-2 text-xs text-ink-soft hover:bg-pencil-mark/15"
          onMouseDown={(e) => {
            if (textareaRef.current) rememberSelection(textareaRef.current);
            e.preventDefault();
          }}
          onClick={(e) => setLanguageAnchor(e.currentTarget)}
        >
          代码块
        </button>
        <button
          type="button"
          aria-label="表格"
          title="表格"
          aria-haspopup="dialog"
          aria-expanded={tableDialog !== null}
          className="font-body flex h-7 shrink-0 items-center rounded-sm px-2 text-xs text-ink-soft hover:bg-pencil-mark/15"
          onMouseDown={(e) => {
            if (textareaRef.current) rememberSelection(textareaRef.current);
            e.preventDefault();
          }}
          onClick={(e) => openTableDialog(e.currentTarget)}
        >
          表格
        </button>
        {toolBtn("chat", "对话", () => applyEdit(insertChatBlock))}
        {toolBtn("image", "插图", () => fileInputRef.current?.click(), uploading)}
        {toolBtn("rule", "分隔线", () => applyEdit(insertRule))}
      </div>
      <span className="me-2 h-5 w-px shrink-0 bg-pencil-mark/30" aria-hidden="true" />
      <div className="flex shrink-0 items-center gap-1">
        <button
          id="editor-canvas-entry"
          type="button"
          aria-label="画一笔"
          title="画一笔"
          disabled={loading || canvasSaving}
          className="font-body flex h-7 shrink-0 items-center gap-1 rounded-sm px-2 text-xs text-ink-soft hover:bg-pencil-mark/15 disabled:opacity-50"
          onClick={() => {
            setCanvasSaving(true);
            void (async () => {
              const id = savedId ?? (await persist(sourceRef.current || "画板笔记"));
              if (id) setCanvasNoteId(id);
              setCanvasSaving(false);
            })();
          }}
        >
          {canvasSaving ? "准备画纸…" : "画一笔"}
        </button>
        {toolBtn("tag", "#标签", () => applyEdit(insertTag))}
      </div>
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onPickImage} />
    </div>
  );

  const renderMirror = () => (
    <div className="ll-editor-mirror" aria-hidden="true">
      <div ref={mirrorInnerRef} className="ll-editor-mirror-content">
        {segments.map((seg, i) => (
          <span key={i} className={`ll-mirror-${seg.style}`}>
            {seg.text}
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <main className="ll-desk ll-editor-desk flex h-dvh flex-col overflow-hidden px-4 py-8 sm:px-8">
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="font-body inline-flex items-center text-sm text-ink-soft underline decoration-pencil-mark underline-offset-4 hover:text-ink"
          >
            ← 返回
          </button>
          <div className="flex items-center gap-2">
            {uploading ? (
              <span className="font-body text-xs text-pencil-text" role="status">
                上传中…
              </span>
            ) : null}
            <Button
              id="editor-save"
              type="button"
              size="sm"
              variant="default"
              style={{ fontFamily: "var(--font-ui-stack)" }}
              onClick={() => void onSaveNow()}
              disabled={loading || (Boolean(editId) && !savedId) || save === "saving"}
            >
              <Icon name="save" size={15} />
              {save === "saving" ? "保存中…" : "保存"}
            </Button>
          </div>
        </div>

        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v === "read" ? "read" : "write")}
          className="mt-4 flex min-h-0 flex-1 flex-col"
        >
          <TabsList className="mb-3 shrink-0">
            <TabsTrigger value="write" seed="editor-tab-write">
              写入
            </TabsTrigger>
            <TabsTrigger value="read" seed="editor-tab-read">
              阅读
            </TabsTrigger>
          </TabsList>

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm bg-paper px-6 py-6 sm:px-8 sm:py-8 shadow-[0_1px_2px_rgb(41_39_35_/_8%),0_12px_32px_rgb(41_39_35_/_10%)]">
            <TabsContent value="write" className="flex min-h-0 flex-1 flex-col">
              {/* eslint-disable react-hooks/refs */}
              {renderToolbar()}
              {/* eslint-enable react-hooks/refs */}

              <div className="grid min-h-0 flex-1 grid-rows-1 gap-5 lg:grid-cols-2">
                {/* 左:源码 textarea + overlay 遮蔽;textarea 自身滚动,overlay 跟随 */}
                <div className="ll-editor-writing min-h-0">
                  <textarea
                    ref={textareaRef}
                    className="ll-editor-area block h-full min-h-0 w-full resize-none border-0 outline-none"
                    placeholder={loading ? "正在翻开这一页…" : "从今天卡住我的一件事写起…"}
                    value={projection.text}
                    onChange={onEdit}
                    onScroll={() => {
                      syncMirrorScroll();
                      schedulePreviewSync("scroll");
                    }}
                    onSelect={onEditorSelection}
                    onKeyUp={onEditorSelection}
                    onMouseUp={onEditorSelection}
                    onFocus={onEditorSelection}
                    onPaste={onPaste}
                    onKeyDown={(e) => {
                      rememberSelection(e.currentTarget);
                      if (tagSuggest && e.key === "Escape") {
                        e.stopPropagation();
                        setTagSuggest(null);
                      }
                    }}
                    onBlur={() => setTagSuggest(null)}
                    disabled={loading}
                    readOnly={loading}
                    aria-busy={loading}
                    autoFocus={autofocus}
                    aria-label="笔记正文"
                  />
                  {renderMirror()}

                  {/* # 标签补全弹层(Phase 6) */}
                  {tagSuggest ? (
                    <div
                      role="listbox"
                      aria-label="标签补全"
                      className="absolute bottom-2 start-6 z-20 flex flex-wrap gap-1 rounded-sm border border-pencil-mark/40 bg-slip p-1.5 shadow-[var(--ll-shadow-loose)]"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      {tagSuggest.options.map((t) => (
                        <button
                          key={t}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => pickTag(t)}
                          className="font-body rounded-sm border border-pencil-mark/40 bg-sticky-yellow/60 px-2 py-0.5 text-xs text-ink hover:bg-sticky-yellow"
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* 右:实时渲染预览(<1024px 隐藏);独立滚动,不带动工具栏 */}
                <div
                  ref={previewRef}
                  data-preview
                  className="ll-editor-preview ll-editor-scroll ll-note-prose hidden min-h-0 overflow-y-auto lg:block lg:border-s lg:border-dashed lg:border-pencil-mark/30 lg:ps-5"
                >
                  {previewContent ? (
                    <NoteContent content={previewContent} seed="editor-preview" />
                  ) : (
                    <p className="font-body text-pencil-text">还没有内容,先写点什么。</p>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="read" className="flex min-h-0 flex-1 flex-col">
              <div data-preview className="ll-editor-scroll ll-note-prose min-h-0 flex-1 overflow-y-auto">
                {previewContent ? (
                  <NoteContent content={previewContent} seed="editor-preview" />
                ) : (
                  <p className="font-body text-pencil-text">还没有内容,先写点什么。</p>
                )}
              </div>
            </TabsContent>
          </div>
        </Tabs>

        {error ? (
          <p className="font-body mt-3 text-sm text-red" role="alert">
            操作失败:{error}
          </p>
        ) : null}
      </div>

      {languageAnchor ? (
        <CodeLanguagePicker
          anchor={languageAnchor}
          onClose={() => setLanguageAnchor(null)}
          onSelect={(language) => {
            setLanguageAnchor(null);
            applyEdit((edit) => insertCodeBlock(edit, language));
          }}
        />
      ) : null}

      {tableDialog ? (
        <TableEditor
          anchor={tableDialog.anchor}
          initialRows={tableDialog.rows}
          mode={tableDialog.mode}
          onApply={applyTable}
          onClose={closeTable}
        />
      ) : null}

      {canvasNoteId ? (
        <NoteCanvas
          noteId={canvasNoteId}
          open
          onOpenChange={(open) => {
            if (!open) setCanvasNoteId(null);
          }}
          onSavingChange={setCanvasSaving}
          onSaved={() => void onCanvasSaved()}
        />
      ) : null}

      {/* 批注纸签(选中文字,第二路径) */}
      {chit ? (
        <div
          className="ll-annot-chit"
          style={{ left: chit.x, top: chit.y, transform: "translate(-50%, 0)" }}
          onMouseDown={onChitMouseDown}
          role="toolbar"
          aria-label="批注"
        >
          {ANNOT_BUTTONS.map((a) => (
            <button
              key={a.kind}
              type="button"
              className="font-body flex h-9 shrink-0 items-center justify-center rounded-sm px-2 text-xs text-ink-soft hover:bg-pencil-mark/15"
              aria-label={a.label}
              title={a.label}
              onClick={() => applyAnnotFromPreview(a.kind)}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* 「已保存」手绘章 */}
      {save === "saved" ? (
        <div className="ll-saved-stamp" style={{ top: 24, right: 24, rotate: `${SAVED_ROTATE}deg` }} aria-hidden="true">
          <Circled tone="red" weight="regular" seed={SAVED_SEED}>
            <span className="ll-saved-label ll-riso">已保存</span>
          </Circled>
        </div>
      ) : null}
    </main>
  );
}
