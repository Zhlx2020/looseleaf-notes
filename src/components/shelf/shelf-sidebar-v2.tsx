"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";

import { useIsMobile } from "@/hooks/use-mobile";
import { DeskDoodle } from "@/components/chrome/desk-doodle";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Paper } from "@/components/ui/paper";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

/**
 * Phase 40 试验:用官方 Looseleaf `sidebar` 组件重做首页左侧栏。
 *
 * 与 v1(`shelf-sidebar.tsx`)功能一一对应,只是外壳换成官方「挂屏顶的便签本」:
 * - 米白 pad 纸 + 长尾夹(官方 Sidebar 自带,`stock="pad"` + `clip`)
 * - 行 = 官方 SidebarMenuButton,选中行由官方 sidebarMark(黄马克笔底 + 手绘括号)标记
 * - 移动端由官方 Sheet 抽屉接管(v1 是窄屏仍占一列)
 * - Phase 45:日历块移除(画面拥挤),纸面改为内容高度 sticky 贴顶,宽度 232px
 *   (shelf-calendar.tsx 保留在仓库但不再被引用;`?date=` 服务端筛选逻辑不受影响)
 *
 * 与官方文档站 NavPad 一致:桌面用 `collapsible="none"` 的内联纸(官方文档站也是这么放的),
 * 移动端另挂一个 `collapsible="offcanvas"` 的 Sidebar —— 它在移动端就是官方 Sheet 抽屉,
 * 桌面端整块 `md:hidden`。这样既保留官方移动抽屉,又不把固定定位的 sidebar 塞进居中的两栏布局。
 *
 * 中文与数字按风格宪法回退系统字体(§3.1 / §3.2-7):官方 `font-hand` 是拉丁手写体,
 * 中文会 fallback 割裂;行选中态的**手绘笔迹**仍由官方 sidebarMark 提供 —— 手绘感来自标记,不来自字形。
 *
 * Phase 48(用户报「侧栏闪」):实测 DOM 静止,真正闪的是右侧「写一张」卡的
 * Typewriter 光标;侧栏自身的问题是**溢出滚动条**(192px 宽下横向 197px、
 * 纵向 327px > 321px,来自选中行手绘括号/ink pad 的外溢)。处理:
 * - 滚动区 `overflow-x-hidden` + 隐藏滚动条视觉(scrollbar-width:none /
 *   ::-webkit-scrollbar 隐藏),纵向仍可滚动;
 * - 行内标题 `min-w-0` + 截断,计数与 ⋯ 不再把行撑破。
 */

export interface ShelfBook {
  id: string;
  title: string;
  count: number;
}

interface ShelfSidebarV2Props {
  books: ShelfBook[];
  looseCount: number;
  error: string | null;
}

type DialogState =
  | { kind: "rename"; id: string; title: string }
  | { kind: "delete"; id: string; title: string }
  | null;

/**
 * 管理入口仅 ADMIN 可见(Phase 28/p28b)。逻辑与 v1 完全一致:
 * 会话在 HttpOnly cookie 里,初值与失败一律按「非管理员」处理,避免入口先出现再消失。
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

export function ShelfSidebarV2({ books, looseCount, error }: ShelfSidebarV2Props) {
  // 用官方 useIsMobile 决定渲染哪一套,而不是同时渲染两套再靠 CSS 隐藏 ——
  // 后者会让侧栏(含全部 ink 笔迹)在 DOM 里存在两份。
  const isMobile = useIsMobile();

  // Provider 只提供官方 Sidebar 需要的上下文;`contents` 让它的包装 div 不参与布局,
  // Sidebar 才能作为两栏布局里的普通 flex 项。
  return (
    <SidebarProvider className="contents">
      {isMobile ? (
        <>
          {/* 移动端:官方 Sidebar 自带 Sheet 抽屉;触发按钮浮在右下,避免改顶栏 */}
          <div className="fixed right-4 bottom-5 z-(--ll-z-sticky)">
            <Paper stock="slip" tilt={false} seed="shelf-mobile-trigger" className="flex items-center gap-1 px-1 py-1">
              <SidebarTrigger className="size-9" aria-label="打开分册" />
              <span className="font-body pe-2 text-sm font-semibold text-ink">分册</span>
            </Paper>
          </div>
          <Sidebar collapsible="offcanvas" stock="pad" seed="shelf-pad-v2">
            <ShelfNav books={books} looseCount={looseCount} error={error} />
          </Sidebar>
        </>
      ) : (
        /* 桌面:官方文档站 NavPad 的同款做法 —— 内联 pad 纸。
           Phase 45:内容高度(不再通高,消掉中部空洞);
           宽度经 --sidebar-width 覆盖为 232px(256px 在 1440 视口下挤压列表)。
           需求②:侧栏不再 sticky 贴顶 —— 与右栏一起随页面滚走,页面不再有第二套
           「贴在屏幕上」的常驻导航。 */
        <div className="shrink-0 self-start [--sidebar-width:192px]">
          {/* Phase 54:桌面端整页固定不滚,侧栏高度被视口高度封顶 ——
              `md:max-h-[calc(100dvh_-_9rem)]` = 视口高 − 顶栏 56px − 网格 pt-6 24px
              − 底部涂鸦条 64px(Phase 55 新增,给下面的静态涂鸦留位,免得被裁掉)。
              分册很多时由 SidebarContent 自己滚(它本来就是 `overflow-y-auto`)。 */}
          <Sidebar
            collapsible="none"
            stock="pad"
            seed="shelf-pad-v2"
            clip
            className="overflow-hidden md:max-h-[calc(100dvh_-_9rem)]"
          >
            <ShelfNav books={books} looseCount={looseCount} error={error} />
          </Sidebar>
          {/* 首页桌面装饰(静态手绘涂鸦,官方 Doodle,无动画 —— Phase 55 撤掉了 Boil 沸腾效果):
              纸签栏下方的桌面留白里摆一小簇「一片叶 + 一本摊开的本子」,贴左边、不压纸签、不压正文。
              <1280 隐藏(纸签栏在窄屏收进抽屉,没有留白可放);
              纯装饰,aria-hidden + pointer-events-none。 */}
          <div className="mt-4 hidden ps-4 xl:block">
            <div className="flex items-end gap-2.5">
              <DeskDoodle name="leaf" size={34} seed="desk-leaf" rotate={-9} />
              <DeskDoodle name="book" size={24} seed="desk-book" rotate={10} />
            </div>
          </div>
        </div>
      )}
    </SidebarProvider>
  );
}

/** 侧栏内容(桌面与移动抽屉共用)。 */
function ShelfNav({ books, looseCount, error }: ShelfSidebarV2Props) {
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view") ?? "all";
  const isAdmin = useIsAdmin();

  const [creating, setCreating] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [openMenu, setOpenMenu] = React.useState<{ id: string; rect: DOMRect } | null>(null);

  // 新建分册的防重守卫(Phase 33,原样照搬):Enter(submit)、disabled 引发的 blur、
  // 表单卸载引发的 blur 都会走到 createBook,守卫在发请求前同步置位挡住后两条。
  // 成功后不复位,只在「重新打开表单」时复位。
  const createInFlightRef = React.useRef(false);

  // 焦点归还(Phase 28 任务 2):⋯ 菜单项点完即卸载,记录打开菜单时的触发按钮作为归还目标。
  const menuTriggerRef = React.useRef<HTMLElement | null>(null);
  const dialogTriggerRef = React.useRef<HTMLElement | null>(null);
  const hadDialogRef = React.useRef(false);

  const openDialog = (next: Exclude<DialogState, null>) => {
    const el = menuTriggerRef.current ?? document.activeElement;
    if (el instanceof HTMLElement) dialogTriggerRef.current = el;
    setDialog(next);
  };

  React.useEffect(() => {
    if (dialog) {
      hadDialogRef.current = true;
      return;
    }
    if (!hadDialogRef.current) return;
    hadDialogRef.current = false;
    dialogTriggerRef.current?.focus();
  }, [dialog]);

  const goto = (nextView: string) => {
    const sp = new URLSearchParams(params.toString());
    sp.set("view", nextView);
    sp.delete("tag");
    sp.delete("date");
    sp.delete("page");
    router.push(`/?${sp.toString()}`);
  };

  const createBook = async () => {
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
      setNewTitle("");
      setCreating(false);
      router.refresh();
    } catch {
      createInFlightRef.current = false;
    } finally {
      setBusy(false);
    }
  };

  const total = books.reduce((n, b) => n + b.count, 0) + looseCount;

  return (
    <>
      {/* pe-3 / pb-3:墨迹 SVG 自带 10–12px pad(选中行括号、分隔线),比行盒多出
          4px;把右侧与底部内边距各加 4px 吸收掉,scrollWidth/scrollHeight 才真正
          等于 client 尺寸(不只是靠 overflow-x-hidden 裁掉)。 */}
      <SidebarContent className="gap-1 overflow-x-hidden overflow-y-auto pt-2 pb-3 pe-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SidebarGroup className="pt-1">
          <SidebarGroupLabel className="justify-between pe-1 font-body text-[0.7rem] font-semibold tracking-[0.16em] text-pencil-text uppercase">
            <span>分册</span>
            <span className="font-body text-[0.7rem] font-semibold tracking-normal tabular-nums text-pencil-text">
              {total}
            </span>
          </SidebarGroupLabel>
          <SidebarMenu>
            <NavRow
              label="全部"
              icon="house"
              count={total}
              active={view === "all"}
              onClick={() => goto("all")}
            />
            {books.map((book) => (
              <SidebarMenuItem key={book.id} className={cn(openMenu?.id === book.id && "z-10")}>
                <SidebarMenuButton
                  isActive={view === book.id}
                  aria-current={view === book.id ? "page" : undefined}
                  onClick={() => goto(book.id)}
                  className={cn("font-body text-[0.9rem] font-semibold", isAdmin && "pe-8")}
                >
                  <Icon name="book-open" className="size-4 text-ink-soft" />
                  <span className="min-w-0 flex-1 truncate">{book.title}</span>
                </SidebarMenuButton>
                <SidebarMenuBadge
                  className={cn(
                    "font-body text-[0.72rem] font-semibold tabular-nums text-pencil-text",
                    isAdmin && "end-8",
                  )}
                >
                  {book.count}
                </SidebarMenuBadge>
                {isAdmin ? (
                  <SidebarMenuAction
                    // 常驻 45%:触屏没有 hover,官方默认的 md:opacity-0 会让 ⋯ 不可达(Phase 9b B1 的教训)
                    className="opacity-45 transition-opacity hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`管理分册 ${book.title}`}
                    aria-expanded={openMenu?.id === book.id}
                    onClick={(e) => {
                      // currentTarget 在 React 合成事件回调返回后会被置空,
                      // 状态更新函数是延迟执行的 —— rect 必须同步取好再传进去。
                      const el = e.currentTarget;
                      const rect = el.getBoundingClientRect();
                      menuTriggerRef.current = el;
                      setOpenMenu((cur) => (cur?.id === book.id ? null : { id: book.id, rect }));
                    }}
                  >
                    <Icon name="ellipsis" />
                  </SidebarMenuAction>
                ) : null}
              </SidebarMenuItem>
            ))}

            <NavRow
              label="散页"
              icon="file"
              count={looseCount}
              active={view === "loose"}
              onClick={() => goto("loose")}
            />
            <NavRow
              label="归档"
              icon="archive"
              active={view === "archive"}
              onClick={() => goto("archive")}
            />

            {/* + 新分册 —— 仅 ADMIN */}
            {isAdmin ? (
              creating ? (
                <li className="px-1 pt-1">
                  <form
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
                </li>
              ) : (
                <li>
                  <SidebarMenuButton
                    onClick={() => {
                      createInFlightRef.current = false;
                      setCreating(true);
                    }}
                    className="font-body text-[0.9rem] text-pencil-text hover:text-ink"
                  >
                    <Icon name="plus" className="size-4" />
                    <span>新分册</span>
                  </SidebarMenuButton>
                </li>
              )
            ) : null}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarSeparator />

        {error ? (
          <p className="font-body px-4 text-xs text-red" role="alert">
            {error}
          </p>
        ) : null}
      </SidebarContent>

      {openMenu ? (
        <BookMenu
          rect={openMenu.rect}
          label={books.find((b) => b.id === openMenu.id)?.title ?? "分册"}
          onClose={() => setOpenMenu(null)}
          onRename={() => {
            const book = books.find((b) => b.id === openMenu.id);
            setOpenMenu(null);
            if (book) openDialog({ kind: "rename", id: book.id, title: book.title });
          }}
          onDelete={() => {
            const book = books.find((b) => b.id === openMenu.id);
            setOpenMenu(null);
            if (book) openDialog({ kind: "delete", id: book.id, title: book.title });
          }}
        />
      ) : null}

      {dialog?.kind === "rename" ? (
        <RenameDialog bookId={dialog.id} initial={dialog.title} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "delete" ? (
        <DeleteBookDialog bookId={dialog.id} title={dialog.title} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}

/** 一行导航:官方 SidebarMenuButton(选中态即官方 sidebarMark)+ 计数。 */
function NavRow({
  label,
  icon,
  count,
  active,
  onClick,
}: {
  label: string;
  icon: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        aria-current={active ? "page" : undefined}
        onClick={onClick}
        className={cn("font-body text-[0.9rem] font-semibold", count !== undefined && "pe-9")}
      >
        <Icon name={icon} className="size-4 text-ink-soft" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </SidebarMenuButton>
      {count !== undefined ? (
        <SidebarMenuBadge className="font-body text-[0.72rem] font-semibold tabular-nums text-pencil-text">
          {count}
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}

/**
 * 分册 ⋯ 菜单。用 portal + fixed 定位(v1 是嵌套 absolute):
 * SidebarContent 是 overflow-auto,内联下拉会被裁掉。点击外部 / Esc 关闭。
 */
function BookMenu({
  rect,
  label,
  onClose,
  onRename,
  onDelete,
}: {
  rect: DOMRect;
  label: string;
  onClose: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const close = (e: MouseEvent) => {
      if (e.target instanceof Element && ref.current?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // 右对齐到 ⋯;下方展开,视口底部放不下时翻到上方。
  const top = Math.min(rect.bottom + 4, window.innerHeight - 96);
  const left = Math.max(8, Math.min(rect.right - 112, window.innerWidth - 120));

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={`管理分册 ${label}`}
      style={{ position: "fixed", top, left }}
      className="z-(--ll-z-overlay) w-28 rounded-sm border border-pencil-mark/40 bg-slip py-1 shadow-[var(--ll-shadow-loose)]"
    >
      <button
        type="button"
        role="menuitem"
        onClick={onRename}
        className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-ink hover:bg-pencil-mark/10"
      >
        重命名
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onDelete}
        className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-red hover:bg-pencil-mark/10"
      >
        删除分册
      </button>
    </div>,
    document.body,
  );
}

/* ---------- 重命名对话框(与 v1 一致) ---------- */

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
 * 删除分册确认 —— 严肃确认框(ia-spec §4):灰白底、正文字体、红色实心按钮、默认聚焦取消。
 * 删除分册会把里面的笔记移到「散页」,不级联删。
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
