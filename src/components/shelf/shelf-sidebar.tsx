"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";

import { ShelfCalendar } from "@/components/shelf/shelf-calendar";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import { cn } from "@/lib/utils";

/**
 * 纸签侧栏(ia-spec §7)—— 桌边一排牛皮纸索引签。
 *
 * - 竖向错位叠放、显示笔记数;固定件收敛(Phase 13a A2):p9b 的黑色长尾夹用户实测太丑,
 *   全部去掉,只在「全部」签顶保留一条短胶带,其余素签
 * - 未选中的签 hover 马克笔横扫(Phase 9b B3);选中签向外抽出并轻微旋转,平贴的 hover 外移
 * - 「全部」= 顶部牛皮纸签;「散页」= 灰白纸;「归档」= 收纳盒
 * - 分册签可点(Phase 13a A3):0 条的分册也能进入其(空)视图;CRUD 走签上常驻的 ⋯(触屏可达,Phase 9b B1)
 * - 散页不可删不可改名
 *
 * 视图状态走 URL(?view=&q=&tag=),刷新列表由服务端重渲染完成。
 */

export interface ShelfBook {
  id: string;
  title: string;
  count: number;
}

interface ShelfSidebarProps {
  books: ShelfBook[];
  looseCount: number;
  error: string | null;
}

type DialogState =
  | { kind: "rename"; id: string; title: string }
  | { kind: "delete"; id: string; title: string }
  | null;

/**
 * 管理入口仅 ADMIN 可见(Phase 28 追加)。
 *
 * 会话在 HttpOnly cookie 里,浏览器 JS 读不到,只能问 `GET /api/auth/session`。
 * 初值与失败一律按「非管理员」处理 —— 未登录、加载中、请求失败都不显示管理入口,
 * 避免普通用户先看到再消失的闪烁。导航(点开分册)不受角色影响。
 */
function useIsAdmin() {
  const [isAdmin, setIsAdmin] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user?: { role?: string } | null } | null) => {
        if (alive) setIsAdmin(String(data?.user?.role ?? "").toUpperCase() === "ADMIN");
      })
      .catch(() => {
        if (alive) setIsAdmin(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  return isAdmin;
}

export function ShelfSidebar({ books, looseCount, error }: ShelfSidebarProps) {
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view") ?? "all";
  const isAdmin = useIsAdmin();

  const [creating, setCreating] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [dialog, setDialog] = React.useState<DialogState>(null);

  // 新建分册的防重守卫(Phase 33)。输入框同时挂了 form onSubmit(Enter)与 onBlur,
  // 提交成功后表单卸载 → 浏览器补发 blur → createBook 二次执行 → 出现两个同名分册。
  // 另外 setBusy(true) 会把输入框 disabled,同样会触发一次 blur。
  // 守卫在发起请求**之前**同步置位,挡住同一轮里的后续路径;
  // **成功后不自动复位** —— 复位只能发生在「重新打开表单」时,否则卸载触发的 blur
  // 会在 finally 复位后趁虚而入。
  const createInFlightRef = React.useRef(false);

  // 焦点归还(Phase 28 任务 2):对话框由 ⋯ 菜单触发,菜单项点完即卸载,
  // 直接记菜单项会指向已消失的节点。TabMenu 在调用回调前先把焦点移回 ⋯ 触发按钮,
  // 这里在打开瞬间记录 activeElement,关机后还给它。
  const dialogTriggerRef = React.useRef<HTMLElement | null>(null);
  const hadDialogRef = React.useRef(false);

  const openDialog = (next: Exclude<DialogState, null>) => {
    const el = document.activeElement;
    if (el instanceof HTMLElement) dialogTriggerRef.current = el;
    setDialog(next);
  };

  React.useEffect(() => {
    if (dialog) {
      hadDialogRef.current = true;
      return;
    }
    // 只在「曾经开过、现在关掉」时归还焦点,避免首次挂载抢焦点。
    if (!hadDialogRef.current) return;
    hadDialogRef.current = false;
    dialogTriggerRef.current?.focus();
  }, [dialog]);

  const goto = (nextView: string) => {
    const sp = new URLSearchParams(params.toString());
    sp.set("view", nextView);
    sp.delete("tag"); // 换视图清掉标签筛选,搜索词保留由用户自行清
    sp.delete("date"); // 日期筛选与标签同理:换视图即回到「这一册的全部」
    sp.delete("page"); // 换视图回第一页(旧页码对新范围可能越界)
    router.push(`/?${sp.toString()}`);
  };

  const createBook = async () => {
    // 同一轮提交只放行一次:Enter(submit)、disabled 引发的 blur、卸载引发的 blur
    // 都会走到这里,守卫把后两条路径挡掉。
    if (createInFlightRef.current) return;
    const title = newTitle.trim();
    if (!title) {
      setCreating(false);
      return;
    }
    createInFlightRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/spaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "创建失败");
      // 创建成功后立即清空并关闭表单(不等待 router.refresh),
      // 这样后续因卸载触发的 blur 面对的是已置位的守卫。
      setNewTitle("");
      setCreating(false);
      router.refresh();
    } catch {
      // 行内输入不弹错误框,失败就留在输入态;放开守卫允许用户重试。
      createInFlightRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  // pt 给「全部」签顶探出的短胶带留空间(Phase 13a A2:长尾夹已去掉)
  // sticky + self-start:列表滚动时纸签栏跟随(官方 NavPad 的 sticky top-[4.75rem] 等价;
  // 本项目顶栏高 56px,取 top-14)。self-start 让 nav 高度收缩到内容,
  // 否则 flex 默认 stretch 会把 nav 拉满整列,sticky 永远不生效。
  // 日历让侧栏变高:sticky 元素超过视口时底部会永远够不到,所以限制高度并允许内部滚动。
  // 滚动条隐藏,视觉上仍是「桌边一排纸签」;⋯ 菜单的 absolute 下拉在 nav 范围内,不受影响。
  return (
    <nav
      aria-label="分册"
      className="sticky top-14 flex max-h-[calc(100dvh-4.5rem)] w-44 shrink-0 self-start flex-col gap-4 overflow-y-auto pt-5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* 「全部」牛皮纸签 —— 唯一带固定件(短胶带)的签 */}
      <ShelfTab
        label="全部"
        count={books.reduce((n, b) => n + b.count, 0) + looseCount}
        active={view === "all"}
        variant="all"
        onClick={() => goto("all")}
        seed={`shelf-all`}
        tape
      />

      {/* 分册签(Phase 13a A3:onClick 之前漏了 —— 0 条分册点击无反应就是这个) */}
      {books.map((book, i) => (
        <ShelfTab
          key={book.id}
          label={book.title}
          count={book.count}
          active={view === book.id}
          variant="book"
          seed={`shelf-${book.id}`}
          offset={i}
          onClick={() => goto(book.id)}
          // 非 ADMIN 不传管理回调 → ShelfTab 不渲染 ⋯、也去掉右侧留白;
          // 签本身的 onClick 导航保持不变。
          onRename={
            isAdmin ? () => openDialog({ kind: "rename", id: book.id, title: book.title }) : undefined
          }
          onDelete={
            isAdmin ? () => openDialog({ kind: "delete", id: book.id, title: book.title }) : undefined
          }
        />
      ))}

      {/* 「散页」灰白纸签 */}
      <ShelfTab
        label="散页"
        count={looseCount}
        active={view === "loose"}
        variant="loose"
        seed="shelf-loose"
        onClick={() => goto("loose")}
      />

      {/* 「归档」签 */}
      <ShelfTab
        label="归档"
        active={view === "archive"}
        variant="archive"
        seed="shelf-archive"
        onClick={() => goto("archive")}
      />

      {/* + 新分册 —— 仅 ADMIN(Phase 28 追加) */}
      {isAdmin && creating ? (
        <form
          className="mt-1 flex items-center gap-1 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            void createBook();
          }}
        >
          <Input
            seed="shelf-new-book"
            autoFocus
            maxLength={24}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onBlur={() => void createBook()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setNewTitle("");
                setCreating(false);
              }
            }}
            aria-label="新分册名"
            className="h-8 text-sm"
            disabled={busy}
          />
        </form>
      ) : null}
      {isAdmin && !creating ? (
        <button
          type="button"
          onClick={() => {
            // 新一轮创建才复位守卫(上一次成功后它保持置位,专门用来拦卸载 blur)。
            createInFlightRef.current = false;
            setCreating(true);
          }}
          className="font-body mt-1 flex h-9 items-center gap-1.5 px-3 text-sm text-pencil-text hover:text-ink"
        >
          <span aria-hidden="true">＋</span> 新分册
        </button>
      ) : null}

      {/* 侧栏日历(Phase 33):点一天筛选当天笔记,再点同一天取消;随纸签栏一起 sticky。 */}
      <ShelfCalendar />

      {error ? (
        <p className="font-body px-3 text-xs text-red" role="alert">
          {error}
        </p>
      ) : null}

      {dialog?.kind === "rename" ? (
        <RenameDialog
          bookId={dialog.id}
          initial={dialog.title}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteBookDialog
          bookId={dialog.id}
          title={dialog.title}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </nav>
  );
}

/* ---------- 单张纸签 ---------- */

type Variant = "all" | "book" | "loose" | "archive";

const VARIANT_STOCK: Record<Variant, "kraft" | "slip" | "paper"> = {
  all: "kraft",
  book: "kraft",
  loose: "slip",
  archive: "slip",
};

function ShelfTab({
  label,
  count,
  active,
  variant,
  seed,
  offset = 0,
  tape = false,
  onClick,
  onRename,
  onDelete,
}: {
  label: string;
  count?: number;
  active: boolean;
  variant: Variant;
  seed: string;
  offset?: number;
  /** 签顶短胶带(Phase 13a A2):只有「全部」签用,其余素签 —— 每屏固定件 ≤ 2-3 个(宪法 §3.3)。 */
  tape?: boolean;
  onClick?: () => void;
  onRename?: () => void;
  onDelete?: () => void;
}) {
  // 分册签上的 ⋯ 下拉是签内 absolute,而每张纸签各自是一个 stacking context:
  // 不把「开着菜单的这张签」抬到兄弟签之上,下拉会被下面几张签盖住(重命名点不到)。
  const [menuOpen, setMenuOpen] = React.useState(false);
  const hasMenu = variant === "book" && Boolean(onRename || onDelete);
  return (
    <Paper
      stock={VARIANT_STOCK[variant]}
      tilt={false}
      seed={seed}
      tape={tape ? "top" : false}
      className={cn(
        "group/tab relative mr-2 transition-[translate,rotate] duration-(--ll-dur-hover) ease-(--ll-ease-settle)",
        active
          ? "-rotate-1 translate-x-1.5 -translate-y-0.5 z-10"
          : "hover:translate-x-1",
        menuOpen && "z-20",
      )}
      style={{ marginTop: offset % 2 === 1 ? -2 : 0 }}
    >
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-start transition-colors duration-(--ll-dur-hover)",
          // 给常驻的 ⋯ 让出位置(44px 触控盒),否则会压在笔记数上
          hasMenu && "pe-12",
          // 官方招牌手法(Phase 9b B3):未选中的签 hover 时马克笔横扫。
          // **选中态保持「外抽 + 微旋」不变**(两范式并存的会议裁决)—— 所以只给未选中签加 hover。
          !active && "hover:ll-swipe",
        )}
      >
        {variant === "archive" ? (
          <span aria-hidden="true" className="text-base leading-none opacity-70">🗂</span>
        ) : null}
        <span className="font-body min-w-0 flex-1 truncate text-[0.86rem] font-semibold text-ink">
          {label}
        </span>
        {count !== undefined ? (
          <span className="ll-num font-body shrink-0 text-[0.72rem] text-pencil-text">{count}</span>
        ) : null}
      </button>
      {hasMenu ? (
        <TabMenu
          onRename={onRename!}
          onDelete={onDelete!}
          label={label}
          onOpenChange={setMenuOpen}
        />
      ) : null}
      {/* 固定件(Phase 13a A2):p9b 给每张签顶加的黑色长尾夹用户实测「很丑」,全部去掉;
          只在「全部」签保留一条 Paper `tape="top"` 的短胶带(ia-spec 原案的克制回归),
          其余素签 —— 固定件总数比 p9b 少,不违反数量纪律。 */}
    </Paper>
  );
}

/**
 * 签上的 ⋯ 菜单(重命名/删除分册)。
 * 触屏可达(Phase 9b B1,与卡片图钉/⋯ 同一处理):常驻 45%,hover / focus / 展开时提满,触控目标 44px。
 */
function TabMenu({
  label,
  onRename,
  onDelete,
  onOpenChange,
}: {
  label: string;
  onRename: () => void;
  onDelete: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  // 菜单项点完即随菜单关闭而卸载;先把焦点还给 ⋯ 触发按钮,
  // 父组件再记录 activeElement 作为对话框关闭后的归还目标(Phase 28 任务 2)。
  const handOff = (action: () => void) => {
    setOpen(false);
    triggerRef.current?.focus();
    action();
  };
  // 把展开状态报给纸签(抬 z-index)。onOpenChange 是父组件的 setState,引用稳定。
  React.useEffect(() => {
    onOpenChange(open);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (e.target instanceof Element && ref.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="absolute end-0 top-1/2 -translate-y-1/2">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`管理分册 ${label}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 items-center justify-center rounded-sm text-pencil-text opacity-45 transition-opacity hover:bg-pencil-mark/15 hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 group-hover/tab:opacity-100"
      >
        <Icon name="ellipsis" size={18} />
      </button>
      {open ? (
        <div
          className="absolute end-0 top-full mt-0.5 z-20 w-28 rounded-sm border border-pencil-mark/40 bg-slip py-1 shadow-[var(--ll-shadow-loose)]"
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handOff(onRename)}
            className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-ink hover:bg-pencil-mark/10"
          >
            重命名
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handOff(onDelete)}
            className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-red hover:bg-pencil-mark/10"
          >
            删除分册
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 重命名对话框 ---------- */

function RenameDialog({ bookId, initial, onClose }: { bookId: string; initial: string; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    const t = title.trim();
    if (!t || t === initial) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/spaces/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: t }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "重命名失败");
      onClose();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogFrame title="重命名分册" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          autoFocus
          value={title}
          maxLength={24}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="分册名"
          className="font-body w-full rounded-sm border border-pencil-mark/50 bg-paper px-3 py-2 text-sm text-ink outline-none focus:border-pencil-mark"
        />
        {error ? <p className="font-body mt-2 text-xs text-red" role="alert">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="font-body rounded-sm border border-pencil-mark/50 px-3 py-1.5 text-sm text-ink hover:bg-pencil-mark/10"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={busy}
            className="font-body rounded-sm bg-marker px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "保存中…" : "保存"}
          </button>
        </div>
      </form>
    </DialogFrame>
  );
}

/**
 * 删除分册确认 —— **严肃确认框**(ia-spec §4):灰白底、正文字体、红色实心按钮、
 * 默认聚焦取消。删除分册会先把它里面的笔记移到「散页」,不级联删。
 */
function DeleteBookDialog({ bookId, title, onClose }: { bookId: string; title: string; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/spaces/${bookId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "删除失败");
      onClose();
      router.push("/");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogFrame title="删除分册" onClose={onClose}>
      <p className="font-body text-sm leading-7 text-ink">
        确定删除分册「{title}」?里面的笔记不会被删除,将移到「散页」。
      </p>
      {error ? <p className="font-body mt-2 text-xs text-red" role="alert">{error}</p> : null}
      <div className="mt-4 flex justify-end gap-2">
        <button
          ref={cancelRef}
          type="button"
          onClick={onClose}
          className="font-body rounded-sm border border-pencil-mark/50 px-3 py-1.5 text-sm text-ink hover:bg-pencil-mark/10"
        >
          取消
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy}
          className="font-body rounded-sm bg-red px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "删除中…" : "删除分册"}
        </button>
      </div>
    </DialogFrame>
  );
}

function DialogFrame({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // portal 到 body(Phase 28,对齐 phase8 note-menu 方案):侧栏的 Paper 是
  // sticky + isolate 的层叠上下文,对话框留在 nav 内部时 z-(--ll-z-overlay)
  // 只在纸签内部生效 —— 遮罩被后续笔记卡盖住,面板只剩一条缝。
  // 这两个对话框只由用户点击后挂载(初始 dialog 为 null),SSR 不会走到这里。
  return createPortal(
    <div
      className="fixed inset-0 z-(--ll-z-overlay) flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-md bg-[#f2f0eb] p-5 text-ink shadow-xl">
        <h2 className="font-body text-base font-semibold">{title}</h2>
        <div className="mt-3">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
