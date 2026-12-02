import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { getSession, safeNext } from "@/lib/auth/session";

import { SignUpForm } from "./signup-form";

export const metadata: Metadata = {
  title: "注册 —— 活页纸",
};

/**
 * 注册页 /signup —— 朋友自助开号。
 *
 * 与 /signin 同构:官方 Paper + Input + Button + Kbd,文字全部系统字体栈。
 * 视觉不手绘正文/标题(§3.1);注册者一律是普通用户,页面上如实说明。
 */
export default function SignUpPage({ searchParams }: PageProps<"/signup">) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="ll-desk min-h-dvh overflow-x-clip px-4 py-10 outline-none sm:px-8"
    >
      <div className="mx-auto flex w-full max-w-md flex-col">
        <Link
          href="/"
          className="font-body -ms-2.5 inline-flex items-center gap-1.5 self-start rounded-[3px_8px_4px_9px/8px_3px_9px_4px] px-2.5 py-1.5 text-sm font-bold text-ink-soft outline-offset-2 transition-colors duration-(--ll-dur-hover) ease-(--ll-ease-out) hover:ll-swipe hover:text-ink"
        >
          <Icon name="arrow-left" size={20} className="text-ink-you" />
          返回时间线
        </Link>

        <Suspense fallback={<SignUpFallback />}>
          <SignUpGate searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function SignUpGate({
  searchParams,
}: {
  searchParams: PageProps<"/signup">["searchParams"];
}) {
  const resolved = await searchParams;
  const raw = resolved.next;
  const requested = safeNext(Array.isArray(raw) ? raw[0] : raw);
  // 不要把 next 指回登录/注册页,避免绕圈。
  const next =
    requested.startsWith("/signin") || requested.startsWith("/signup") ? "/" : requested;

  const session = await getSession();
  if (session) redirect(next);

  return <SignUpSheet next={next} />;
}

function SignUpSheet({ next }: { next: string }) {
  return (
    <Paper
      as="section"
      stock="card"
      rules="none"
      tilt={false}
      tape="top"
      seed="signup-sheet"
      className="relative mt-5 px-6 py-8 sm:px-8"
    >
      <header>
        {/* 标题文字属于正文层 —— 系统字体,不手绘(§3.1)。 */}
        <h1 className="font-body text-[1.7rem] leading-tight font-bold text-ink">注册</h1>
        <p className="font-body mt-2 text-sm leading-6 text-ink-soft">
          开一个自己的账号,开始写笔记、留评论。
        </p>
      </header>

      <SignUpForm next={next} />

      <footer className="mt-7 border-t border-line-soft pt-4">
        <p className="font-body text-xs leading-5 text-pencil-text">
          注册账号是普通成员:可以写笔记、评论;分册管理仅管理员可用。
        </p>
        <p className="font-body mt-1 text-xs leading-5 text-pencil-text">
          已有账号?
          <Link
            href={next === "/" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`}
            className="ms-1 font-semibold text-ink underline decoration-pencil-mark decoration-1 underline-offset-2 hover:text-ink-you"
          >
            去登录
          </Link>
        </p>
      </footer>
    </Paper>
  );
}

function SignUpFallback() {
  return (
    <Paper
      as="div"
      stock="card"
      rules="none"
      tilt={false}
      seed="signup-loading"
      className="mt-5 px-6 py-8 sm:px-8"
    >
      <div className="h-7 w-24 rounded-sm bg-pencil-mark/25" />
      <div className="mt-3 h-4 w-3/4 rounded-sm bg-pencil-mark/15" />
      <div className="mt-6 h-9 w-full rounded-sm bg-pencil-mark/10" />
      <div className="mt-4 h-9 w-full rounded-sm bg-pencil-mark/10" />
      <div className="mt-4 h-9 w-full rounded-sm bg-pencil-mark/10" />
      <p className="sr-only" role="status">
        正在准备注册…
      </p>
    </Paper>
  );
}
