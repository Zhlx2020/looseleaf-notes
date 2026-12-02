"use client";

/**
 * 临时验收页(Phase 4 spike)。只用来跑画板与分享图并截图,不属于产品路由。
 * 交付时删除。
 */

import * as React from "react";

import { NoteCanvas } from "@/components/canvas/note-canvas";
import { Paper } from "@/components/ui/paper";
import { downloadShareImage, shareNoteImage } from "@/lib/share";
import type { Note } from "@/lib/memos/types";

const DEFAULT_ID = "nK5wAhcaY3z9B8gMGRMAXk";

export default function SpikeCanvasPage() {
  const noteId = DEFAULT_ID;
  const [note, setNote] = React.useState<Note | null>(null);
  const [imageUrl, setImageUrl] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/memos/${noteId}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        if (!cancelled) setNote(data.note as Note);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  const generate = async () => {
    if (!note) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await shareNoteImage({
        content: note.content,
        createTime: note.createTime,
        id: note.id,
      });
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      setImageUrl(URL.createObjectURL(blob));
      // 供截图脚本取用
      (window as unknown as { __shareBlob?: Blob }).__shareBlob = blob;
      downloadShareImage(blob, `share-${note.id}.png`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="ll-desk min-h-dvh px-4 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <Paper stock="paper" rules="none" tilt={false} seed="spike-head" className="px-6 py-5">
          <h1 className="font-body text-xl font-semibold text-ink">Phase 4 验收页</h1>
          <p className="font-body mt-1 text-sm text-pencil-text">
            note: <code className="font-mono text-xs">{noteId}</code>
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <NoteCanvas
              noteId={noteId}
              onReady={(handle) => {
                (window as unknown as { __canvasHandle?: unknown }).__canvasHandle = handle;
              }}
            />
            <button
              id="gen-share"
              type="button"
              className="font-body rounded-sm border border-pencil-mark/60 px-3 py-1.5 text-sm text-ink"
              onClick={generate}
              disabled={!note || busy}
            >
              {busy ? "生成中…" : "生成分享图"}
            </button>
            {error ? (
              <span className="font-body text-xs text-red" role="alert">
                {error}
              </span>
            ) : null}
          </div>
        </Paper>

        <Paper stock="paper" rules="none" tilt={false} seed="spike-note" className="px-6 py-5">
          <h2 className="font-body text-base font-semibold text-ink">笔记原文(已剥离元数据)</h2>
          <pre className="font-body mt-2 text-sm whitespace-pre-wrap text-ink-soft">
            {note?.content ?? "加载中…"}
          </pre>
        </Paper>

        {imageUrl ? (
          <div className="flex flex-col gap-2">
            <p className="font-body text-sm text-pencil-text">分享图预览</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              id="share-preview"
              src={imageUrl}
              alt="分享图预览"
              className="w-full rounded-sm ring-1 ring-pencil-mark/25"
            />
          </div>
        ) : null}
      </div>
    </main>
  );
}
