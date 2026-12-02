"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

/**
 * 评论输入框(Phase 17)。
 *
 * 输入区保持朴素:普通 textarea + 细实线描边,不套 Ink 的手绘输入框
 * (风格宪法 §3.2-5「禁止手绘输入框边框」)。提交按钮是官方 Button。
 *
 * 登录态由服务端 CommentSection 判定;如果 cookie 在页面打开后过期,
 * POST 会 401,这里把用户带去登录页并回跳本条笔记。
 */

export function CommentForm({ noteId }: { noteId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const submit = React.useCallback(async () => {
    const content = value.trim();
    if (!content || pending) return;
    setPending(true);
    setError(null);
    setSent(false);
    try {
      const response = await fetch(
        `/api/memos/${encodeURIComponent(noteId)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        },
      );
      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (response.status === 401) {
        router.push(`/signin?next=${encodeURIComponent(pathname)}`);
        return;
      }
      if (!response.ok) {
        setError(data?.error ?? `评论失败(HTTP ${response.status})`);
        return;
      }

      setValue("");
      setSent(true);
      router.refresh();
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setSent(false), 2000);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPending(false);
    }
  }, [noteId, pathname, pending, router, value]);

  return (
    <form
      className="mt-5 border-t border-line-soft pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`comment-${noteId}`} className="sr-only">
        写下你的评论
      </label>
      <textarea
        id={`comment-${noteId}`}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            void submit();
          }
        }}
        rows={3}
        maxLength={2000}
        placeholder="写下你的评论…"
        disabled={pending}
        className="font-body w-full resize-y rounded-sm border border-line-soft bg-paper px-3 py-2 text-[0.95rem] leading-7 text-ink outline-none placeholder:text-pencil-text focus:border-pencil-mark disabled:opacity-70"
      />

      {error ? (
        <p role="alert" className="font-body mt-2 text-sm text-red">
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-body text-xs text-pencil-text">
          Ctrl / ⌘ + Enter 发送
        </span>
        <div className="flex items-center gap-2">
          {sent ? (
            <span role="status" className="font-body text-xs text-green">
              已贴到评论区
            </span>
          ) : null}
          <Button
            type="submit"
            size="sm"
            seed={`comment-submit-${noteId}`}
            disabled={pending || !value.trim()}
          >
            <Icon name="send" size={14} />
            {pending ? "发送中…" : "发送"}
          </Button>
        </div>
      </div>
    </form>
  );
}
