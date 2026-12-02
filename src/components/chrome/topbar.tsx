"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Paper } from "@/components/ui/paper";
import { Kbd, KbdGroup } from "@/components/chrome/kbd";
import { cn } from "@/lib/utils";

/**
 * 全局顶栏(Phase 11a S1;Phase 13a A1 收敛)—— 官方 `dk-topbar` 的本地化:
 *   sticky top + 米白纸(slip)+ 手绘描边(Paper 的 ink 描边)
 *   左 logo(红封面小笔记本 + 「活页纸」系统字 + ll-riso)
 *   中导航 tabs(hover / 当前页 ll-swipe 马克笔)
 *   右搜索输入框(全局唯一搜索入口,Ctrl K 键帽提示)
 *
 * 与官方的刻意差异(中文兼容,见 docs/phase11a/FINDINGS.md):
 *   - 官方 logo「Looseleaf」用 font-script;中文「活页纸」用系统黑体 + ll-riso,不 font-script
 *   - 官方 Ctrl K 开命令面板(本仓库 backlog,不做);这里 Ctrl K = 聚焦本搜索框
 *
 * Phase 13a A1(用户实测「首页搜索,写一张重复」):
 *   - 搜索:p11a 的触发按钮(聚焦列表搜索框)升级为真输入框,列表区搜索框删除 —— 全页一份
 *   - 新建:顶栏「写一张」按钮删除,新建入口收敛为列表置顶空白卡(§3.11 的 N 快捷键 + 光标语义在那里)
 *
 * 导航项与侧栏视图同步:`/`、`/?view=loose`、`/?view=archive`,当前页 `aria-current="page"`。
 * 搜索范围随当前视图:view 参数不动、只更新 q,分册视图里搜仍限本分册(与原列表框行为一致)。
 */
const NAV = [
  { label: "全部", view: "" },
  { label: "散页", view: "loose" },
  { label: "归档", view: "archive" },
] as const;

type Hint = readonly [string, string];
const PC_HINT: Hint = ["Ctrl", "K"];
const MAC_HINT: Hint = ["⌘", "K"];
const isMac = (): boolean => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");

/**
 * 官方 useShortcutHint 的等价实现:Mac 显示 ⌘K,其余 Ctrl K。两键各一枚键帽。
 * `navigator.platform` 是外部只读值,用 useSyncExternalStore 读:SSR 出 PC 版,
 * 客户端 hydrate 时同步取真值 —— 比 effect + setState 少一轮渲染,也不会 lint 报 set-state-in-effect。
 */
function useShortcutHint(): Hint {
  return React.useSyncExternalStore(
    () => () => {},
    isMac,
    () => false,
  )
    ? MAC_HINT
    : PC_HINT;
}

/**
 * 视图对应的搜索 placeholder:让「在分册里搜仍限本分册」可见。
 */
function searchPlaceholder(view: string): string {
  if (view === "" || view === "all") return "搜索全部笔记…";
  if (view === "loose") return "在散页里搜索…";
  if (view === "archive") return "在归档里搜索…";
  return "在这个分册里搜索…";
}

/* ---------- 用户区(Phase 17) ---------- */

interface SessionUser {
  name: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: string;
}

/**
 * 会话在 HttpOnly cookie 里,浏览器 JS 读不到,所以用户区走
 * `GET /api/auth/session`(不含 token,只回展示信息)。
 * `user === undefined` = 还在加载,渲染一个等宽占位,避免布局跳动。
 *
 * setState 发生在 await 之后,符合仓库的 react-hooks/set-state-in-effect 约束。
 */
function useSessionUser() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = React.useState<SessionUser | null | undefined>(undefined);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: SessionUser | null } | null) => {
        if (alive) setUser(data?.user ?? null);
      })
      .catch(() => {
        if (alive) setUser(null);
      });
    return () => {
      alive = false;
    };
  }, [pathname]);

  const signOut = React.useCallback(async () => {
    setPending(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      setPending(false);
      setUser(null);
      router.refresh();
    }
  }, [router]);

  return { user, pending, signOut };
}

function UserArea({ nextPath }: { nextPath: string }) {
  const { user, pending, signOut } = useSessionUser();

  if (user === undefined) {
    return (
      <div aria-hidden="true" className="ms-1 flex size-7 shrink-0 items-center justify-center">
        <span className="size-6 rounded-full bg-pencil-mark/15" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ms-0.5 flex shrink-0 items-center gap-0.5">
        <Button asChild variant="ghost" size="sm" seed="topbar-signin">
          <Link href={`/signin?next=${encodeURIComponent(nextPath)}`}>
            <Icon name="log-in" size={16} />
            <span className="font-body hidden sm:inline">登录</span>
            <span className="sr-only sm:hidden">登录</span>
          </Link>
        </Button>
        {/* Phase 27:开放注册入口。窄屏空间紧张,只在 sm+ 露出文字。 */}
        <Button asChild variant="ghost" size="sm" seed="topbar-signup" className="max-sm:hidden">
          <Link href={`/signup?next=${encodeURIComponent(nextPath)}`}>
            <span className="font-body">注册</span>
          </Link>
        </Button>
      </div>
    );
  }

  const initial = Array.from(user.displayName || user.username)[0] ?? "?";
  return (
    <div className="ms-0.5 flex shrink-0 items-center gap-1">
      <span
        aria-hidden="true"
        title={user.displayName}
        className="font-body flex size-7 items-center justify-center rounded-full border border-line-soft bg-sticky-yellow text-[0.78rem] font-bold text-ink"
      >
        {initial}
      </span>
      <span className="sr-only">当前用户:{user.displayName}</span>
      <span className="font-body hidden max-w-24 truncate text-sm font-semibold text-ink sm:inline">
        {user.displayName}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="退出登录"
        title="退出登录"
        onClick={() => void signOut()}
        disabled={pending}
      >
        <Icon name="log-out" size={16} />
      </Button>
    </div>
  );
}

export function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view") ?? "";
  const qParam = params.get("q") ?? "";
  const hint = useShortcutHint();

  const inputRef = React.useRef<HTMLInputElement | null>(null);
  // draft:正在输入、还没提交进 URL 的词。qParam 变化(提交追上 / 外部导航)时清掉,
  // 输入框跟着 URL 走。用 React 官方「渲染时调整 state」范式(不用 effect,react-hooks/set-state-in-effect)。
  const [draft, setDraft] = React.useState<string | null>(null);
  const [prevQ, setPrevQ] = React.useState(qParam);
  if (prevQ !== qParam) {
    setPrevQ(qParam);
    setDraft(null);
  }
  const value = draft ?? qParam;
  const timer = React.useRef<number | undefined>(undefined);
  // 登录成功后回到当前视图(保留 view/q/tag);已经在登录页时回首页。
  const queryString = params.toString();
  const nextPath =
    pathname === "/signin" ? "/" : `${pathname}${queryString ? `?${queryString}` : ""}`;

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const onQueryChange = (v: string) => {
    setDraft(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const sp = new URLSearchParams(params.toString());
      // view / tag 不动:搜索范围随当前视图(在分册里搜仍限该分册)
      if (v.trim()) sp.set("q", v.trim());
      else sp.delete("q");
      router.push(`/?${sp.toString()}`);
    }, 200);
  };

  const focusSearch = React.useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  // Ctrl/Cmd+K → 聚焦本搜索框。编辑器 / 输入框里不抢,只在已是搜索框时全选。
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
        if (t instanceof HTMLInputElement && t.type === "search") {
          e.preventDefault();
          t.select();
        }
        return;
      }
      e.preventDefault();
      focusSearch();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusSearch]);

  return (
    <div className="sticky top-0 z-(--ll-z-sticky) h-14 px-2 pt-2 print:hidden sm:px-4">
      <Paper
        as="header"
        stock="slip"
        tilt={false}
        rules="none"
        shadow="loose"
        seed="topbar"
        className="flex h-full items-center gap-1 px-2 sm:gap-2 sm:px-3"
      >
        {/* logo:官方 LogoMark 的红封面小笔记本(原样 SVG,圆孔用 --ll-desk 跟随桌面色) */}
        <Link
          href="/"
          className="group/logo flex shrink-0 items-center gap-1.5 px-1 outline-offset-4"
          aria-label="活页纸 —— 首页"
        >
          <LogoMark
            size={34}
            className="transition-rotate duration-(--ll-dur-pop) ease-pop group-hover/logo:-rotate-6 max-[359px]:hidden"
          />
          <span className="font-body ll-riso text-[1.45rem] leading-none font-bold text-ink">活页纸</span>
        </Link>

        {/* 导航 tabs(官方 dk-topnav-link:hover / 当前页 ll-swipe) */}
        <nav aria-label="视图" className="ms-3 hidden items-center gap-0.5 sm:flex">
          {NAV.map((item) => {
            const current = pathname === "/" && view === item.view;
            return (
              <Link
                key={item.view || "all"}
                href={item.view ? `/?view=${item.view}` : "/"}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "font-body px-3 py-1.5 text-[0.9rem] font-bold text-ink-soft hover:ll-swipe hover:text-ink",
                  current && "ll-swipe text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* 搜索(Phase 13a A1):全局唯一搜索入口。原 p11a 是 outline 按钮(聚焦列表框),
            列表框删除后这里升级为真输入框:200ms 防抖 → /?q=,view/tag 随 URL 保留。
            有词时键帽换成 × 清空。 */}
        <div className="relative flex min-w-0 items-center sm:w-56 lg:w-72">
          <Icon name="search" size={16} className="pointer-events-none absolute start-2.5 text-pencil-text" />
          <input
            ref={inputRef}
            type="search"
            value={value}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={searchPlaceholder(view)}
            aria-label="搜索笔记"
            aria-keyshortcuts="Control+K Meta+K"
            className="font-body h-8 w-full min-w-0 rounded-sm border border-line-soft bg-paper ps-8 pe-14 text-sm text-ink outline-none placeholder:text-pencil-text focus:border-pencil-mark [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {value ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => onQueryChange("")}
              className="absolute end-1.5 flex size-6 items-center justify-center rounded-sm text-pencil-text hover:bg-pencil-mark/15"
            >
              <span aria-hidden="true">×</span>
            </button>
          ) : (
            <KbdGroup aria-hidden="true" className="pointer-events-none absolute end-1.5 max-sm:hidden">
              <Kbd>{hint[0]}</Kbd>
              <Kbd>{hint[1]}</Kbd>
            </KbdGroup>
          )}
        </div>

        <UserArea nextPath={nextPath} />
      </Paper>
    </div>
  );
}

/* 官方 LogoMark(docs/shell/LogoMark.tsx)原样 —— 红封面小笔记本。颜色全部走 token,不硬编码。 */
const RULES = [14.5, 20.5, 26.5, 32.5, 38.5];
const HOLES = [12.8, 24.4, 36];

function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      data-slot="logo-mark"
      viewBox="0 0 48 48"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={cn("shrink-0 overflow-visible", className)}
    >
      <g transform="rotate(-6 26 24)">
        <path
          d="M14.6 5.1Q26.4 4.5 38.6 4.8Q41 4.9 41.1 7.3Q41.6 24.4 41.4 40.9Q41.3 43.3 38.9 43.4Q25.8 44 14.2 43.8Q11.8 43.7 11.8 41.4Q11.6 24 12 7.6Q12.1 5.2 14.6 5.1Z"
          fill="var(--ll-paper)"
          stroke="var(--ll-ink)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {RULES.map((y) => (
          <path
            key={y}
            d={`M22.8 ${y}H38.4`}
            stroke="var(--ll-ink-you)"
            strokeOpacity="0.5"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        ))}
        <path
          d="M24.2 20.1Q30.2 19.4 35.6 20"
          stroke="var(--ll-marker)"
          strokeOpacity="0.9"
          strokeWidth="3.4"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M20.6 5.8L20.8 43" stroke="var(--ll-red)" strokeOpacity="0.85" strokeWidth="1.3" strokeLinecap="round" />
        {HOLES.map((y) => (
          <circle key={y} cx="16.2" cy={y} r="2.1" fill="var(--ll-desk)" stroke="var(--ll-ink)" strokeWidth="1.5" />
        ))}
      </g>
    </svg>
  );
}
