"use client";

import * as React from "react";

import { Kbd } from "@/components/chrome/kbd";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * 注册表单 —— 官方 Input + Button + Kbd。
 *
 * 与登录表单同样的约束:
 * - 密码只在 state 里,POST 给 BFF 后立即丢弃
 * - 错误文案走系统字体 + 红色,不做手绘(§3.2-8 / §3.5)
 * - 客户端校验只是提前反馈,真正生效的是 BFF 的校验(Memos 允许弱密码,
 *   长度限制必须由我们做)
 */

const USERNAME_RE = /^[A-Za-z0-9_]+$/;

type SignUpResponse = { user?: unknown; error?: string; created?: boolean };

export function SignUpForm({ next }: { next: string }) {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function validate(): string | null {
    const name = username.trim();
    if (name.length < 3 || name.length > 32) return "用户名需 3-32 个字符";
    if (!USERNAME_RE.test(name)) return "用户名只能包含字母、数字和下划线";
    if (password.length < 8) return "密码至少 8 位";
    if (password.length > 128) return "密码最多 128 位";
    if (password !== confirm) return "两次输入的密码不一致";
    return null;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // role 不传 —— 服务端也会硬编码 USER,这里是双重保证。
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await response.json().catch(() => null)) as SignUpResponse | null;

      if (!response.ok) {
        setError(data?.error ?? `注册失败(HTTP ${response.status})`);
        setPending(false);
        return;
      }

      // 账号建好但自动登录失败:带去登录页,避免用户以为注册没成功。
      if (!data?.user) {
        window.location.assign(
          next === "/" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`,
        );
        return;
      }

      // 整页跳转:确保目标页的 Server Component 读到新 cookie。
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
          minLength={3}
          maxLength={32}
          disabled={pending}
          placeholder="3-32 位字母、数字或下划线"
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
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          disabled={pending}
          placeholder="至少 8 位"
          aria-label="密码"
          style={{ fontFamily: "var(--font-ui-stack)" }}
        />
      </label>

      <label className="font-body flex flex-col gap-1.5 text-sm font-semibold text-ink">
        确认密码
        <Input
          name="confirm"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          disabled={pending}
          placeholder="再输一次"
          aria-label="确认密码"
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
        seed="signup-submit"
        className="mt-1 w-full"
      >
        {pending ? "正在创建账号…" : "注册并登录"}
      </Button>

      <p className="font-body flex items-center justify-center gap-1.5 text-xs text-pencil-text">
        按 <Kbd>Enter</Kbd> 注册
      </p>
    </form>
  );
}
