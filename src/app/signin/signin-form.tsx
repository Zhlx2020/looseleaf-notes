"use client";

import * as React from "react";

import { Kbd } from "@/components/chrome/kbd";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * 登录表单 —— 官方 Input + Button + Kbd。
 *
 * 性能与安全:
 * - 密码只存在这个组件的 state 里,POST 给本项目的 BFF;BFF 转发给 Memos 后
 *   立即丢弃,只在 HttpOnly cookie 里留下 JWT。
 * - 错误文案属于功能态,走系统字体 + 红色,不做手绘(§3.2-8 / §3.5)。
 */

export function SignInForm({ next }: { next: string }) {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(data?.error ?? `登录失败(HTTP ${response.status})`);
        setPending(false);
        return;
      }
      // 整页跳转:确保目标页的 Server Component 读到新 cookie,
      // 也避开 Router Cache 里登录前的游客版本。
      window.location.assign(next);
    } catch (cause) {
      setError((cause as Error).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
      <label className="font-body flex flex-col gap-1.5 text-sm font-semibold text-ink">
        用户名
        <Input
          name="username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          required
          disabled={pending}
          placeholder="Memos 用户名"
          aria-label="用户名"
          style={{ fontFamily: "var(--font-ui-stack)" }}
        />
      </label>

      <label className="font-body flex flex-col gap-1.5 text-sm font-semibold text-ink">
        密码
        <Input
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          disabled={pending}
          placeholder="密码"
          aria-label="密码"
          style={{ fontFamily: "var(--font-ui-stack)" }}
        />
      </label>

      {error ? (
        <p
          role="alert"
          className="font-body rounded-sm border border-red/45 bg-paper px-3 py-2 text-sm text-red"
        >
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        size="lg"
        disabled={pending}
        seed="signin-submit"
        className="mt-1 w-full"
      >
        {pending ? "正在登录…" : "登录"}
      </Button>

      <p className="font-body flex items-center justify-center gap-1.5 text-xs text-pencil-text">
        按 <Kbd>Enter</Kbd> 登录
      </p>
    </form>
  );
}
