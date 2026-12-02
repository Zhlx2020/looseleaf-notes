import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { getSession, safeNext } from "@/lib/auth/session";

import { SignInForm } from "./signin-form";

export const metadata: Metadata = {
  title: "登录 —— 活页纸",
};

/**
 * 登录页 /signin —— 接 Memos 用户体系,不自建账号。
 *
 * 官方组件:Paper(外壳)+ Input + Button + Kbd(表单),文字全部系统字体栈。
 * 访客模式不设读墙;登录只决定「能不能写」。
 */
export default function SignInPage({ searchParams }: PageProps<"/signin">) {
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

        <Suspense fallback={<SignInFallback />}>
          <SignInGate searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function SignInGate({
  searchParams,
}: {
  searchParams: PageProps<"/signin">["searchParams"];
}) {
  const resolved = await searchParams;
  const raw = resolved.next;
  const requested = safeNext(Array.isArray(raw) ? raw[0] : raw);
  // 已登录就别再停在登录页(也不要把 next 指回登录页,避免自己跳自己)。
  const next = requested.startsWith("/signin") ? "/" : requested;

  const session = await getSession();
  if (session) redirect(next);

  return <SignInSheet next={next} />;
}

function SignInSheet({ next }: { next: string }) {
  return (
    <Paper
      as="section"
      stock="card"
      rules="none"
      tilt={false}
      tape="top"
      seed="signin-sheet"
      className="relative mt-5 px-6 py-8 sm:px-8"
    >
      <header>
        {/* 标题文字属于正文层 —— 系统字体,不手绘(§3.1)。 */}
        <h1 className="font-body text-[1.7rem] leading-tight font-bold text-ink">登录</h1>
        <p className="font-body mt-2 text-sm leading-6 text-ink-soft">
          用 Memos 账号登录,继续在活页纸上书写。
        </p>
      </header>

      <SignInForm next={next} />

      <footer className="mt-7 border-t border-line-soft pt-4">
        <p className="font-body text-xs leading-5 text-pencil-text">
          游客可以只读浏览;写笔记、评论需要登录。
        </p>
        <p className="font-body mt-1 text-xs leading-5 text-pencil-text">
          还没有账号?
          <Link
            href={next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`}
            className="ms-1 font-semibold text-ink underline decoration-pencil-mark decoration-1 underline-offset-2 hover:text-ink-you"
          >
            现在注册
          </Link>
        </p>
      </footer>
    </Paper>
  );
}

function SignInFallback() {
  return (
    <Paper
      as="div"
      stock="card"
      rules="none"
      tilt={false}
      seed="signin-loading"
      className="mt-5 px-6 py-8 sm:px-8"
    >
      <div className="h-7 w-24 rounded-sm bg-pencil-mark/25" />
      <div className="mt-3 h-4 w-3/4 rounded-sm bg-pencil-mark/15" />
      <div className="mt-6 h-9 w-full rounded-sm bg-pencil-mark/10" />
      <div className="mt-4 h-9 w-full rounded-sm bg-pencil-mark/10" />
      <p className="sr-only" role="status">
        正在准备登录…
      </p>
    </Paper>
  );
}
