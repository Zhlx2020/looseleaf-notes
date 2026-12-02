"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

/**
 * 卡片与详情页共用的笔记管理动作(ia-spec §4):
 * - 置顶(图钉)= 一等公民
 * - ⋯ 菜单:移至分册 / 归档 / 删除(删除置底标红)
 * - 删除 = 严肃确认框(灰白底、正文字体、红色实心钮、默认聚焦取消、无手绘元素)
 * - 删除成功后 5 秒撤销 toast
 *
 * 触屏可达(Phase 9b B1):触屏没有 hover,「hover 才显形」等于不可达。
 * 卡片上的图钉 / ⋯ **常驻**(铅笔灰 45%),卡片 hover 或 focus-within 提满;
 * 触控目标 44×44。详情页的 compact ⋯ 本来就常驻,保持 28px 不动。
 *
 * 下拉面板用 `createPortal` 渲染到 body(任务 1 阻断修复):菜单 absolute 在卡片内部
 * 会被纸面容器 overflow 裁掉「删除」项。portal + fixed 定位,按触发按钮
 * `getBoundingClientRect()` 计算,右对齐、下方展开,视口边缘翻转。
 *
 * Phase 29 权限门禁:管理动作(置顶 / 移至分册 / 归档 / 删除 / 编辑)只对
 * **ADMIN 或笔记作者本人**显示。普通用户 / 游客看别人的笔记时整组动作隐藏
 * (菜单里没有纯只读项,所以图钉和 ⋯ 一起隐藏,不留空壳)。
 *
 * 为什么组件自己去取 creator:调用方(TimelineCard / 详情页)只传了 noteId 与
 * 状态,没有 creator;本阶段文件所有权限定只能改本文件,所以用
 * `GET /api/memos/<id>` 自取。角色是 ADMIN 时无需知道作者,直接放行,
 * 因此管理员视角零额外请求、也不会出现「先出菜单再消失」的闪烁。
 */

export interface MenuItemBook {
  id: string;
  title: string;
}

/**
 * Phase 35:详情页 ⋯ 菜单里的「贴一张 / 更换贴纸」与右上角贴纸控件共用同一个 picker。
 * 两者是兄弟组件(一个在标题行、一个在纸角),服务端页面无法传回调,
 * 所以用一个 DOM 事件把「打开 picker」的意图交给贴纸控件(它自己控制 open 状态)。
 * 事件定义放在菜单侧:时间线卡片也会加载本模块,但只有详情页渲染贴纸控件,
 * 反向 import(note-actions 依赖本文件)不会把分享图那一大坨带进首页 bundle。
 */
export const OPEN_STICKER_PICKER_EVENT = "ll:open-sticker-picker";

interface NoteMenuProps {
  noteId: string;
  pinned: boolean;
  spaceId: string | null;
  archived?: boolean;
  books: MenuItemBook[];
  /** 详情页内联模式:不渲染 hover 图钉。 */
  compact?: boolean;
  /** 当前状态贴纸的状态名;仅详情页传,用于决定菜单文案(贴一张 / 更换贴纸)。 */
  stickerStatus?: string | null;
}

const MENU_WIDTH = 160; // w-40

/* ---------- Phase 29:管理权限 ---------- */

interface CurrentUser {
  name: string;
  username: string;
  role: string;
}

/** `loading` 时渲染等尺寸占位,避免卡片动作区在权限判定前后跳动。 */
type Permission = "loading" | "manage" | "readonly";

/**
 * 会话与 creator 的模块级缓存:一页里可能有 5 张卡,它们读的是同一份 session;
 * 同一个 noteId 的 creator 也不会变。会话缓存 30 秒 —— 退出/切换账号后
 * 顶栏 `router.refresh()` 通常伴随导航,过期兜底即可。
 */
let sessionCache: { at: number; user: CurrentUser | null } | null = null;
let sessionInflight: Promise<CurrentUser | null> | null = null;
const SESSION_TTL = 30_000;

async function loadCurrentUser(): Promise<CurrentUser | null> {
  if (sessionCache && Date.now() - sessionCache.at < SESSION_TTL) return sessionCache.user;
  if (!sessionInflight) {
    sessionInflight = fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (data?.user ?? null) as CurrentUser | null)
      .catch(() => null)
      .finally(() => {
        sessionInflight = null;
      });
  }
  const user = await sessionInflight;
  sessionCache = { at: Date.now(), user };
  return user;
}

const creatorCache = new Map<string, Promise<string | null>>();

/** `GET /api/memos/<id>` 返回的 note 带 creator(`users/<username>`)。 */
function loadNoteCreator(noteId: string): Promise<string | null> {
  let pending = creatorCache.get(noteId);
  if (!pending) {
    pending = fetch(`/api/memos/${noteId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => (data?.note?.creator as string | undefined) ?? null)
      .catch(() => null);
    creatorCache.set(noteId, pending);
  }
  return pending;
}

/** ADMIN 一律放行;否则只有作者本人能管理自己的笔记。 */
function useNotePermission(noteId: string): Permission {
  const [permission, setPermission] = React.useState<Permission>("loading");

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const user = await loadCurrentUser();
      if (!alive) return;
      if (!user) {
        setPermission("readonly");
        return;
      }
      if (user.role === "ADMIN") {
        setPermission("manage");
        return;
      }
      const creator = await loadNoteCreator(noteId);
      if (!alive) return;
      setPermission(creator && creator === user.name ? "manage" : "readonly");
    })();
    return () => {
      alive = false;
    };
  }, [noteId]);

  return permission;
}

export function NoteMenu({
  noteId,
  pinned,
  spaceId,
  archived = false,
  books,
  compact = false,
  stickerStatus,
}: NoteMenuProps) {
  const router = useRouter();
  const permission = useNotePermission(noteId);
  const [open, setOpen] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = React.useState<{ left: number; top: number } | null>(null);

  // 打开时计算 portal 菜单位置(右对齐、下方展开);渲染后再按实际高度做边缘翻转。
  const layout = React.useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 8;
    const menuH = menu.offsetHeight;
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;

    let left = rect.right - MENU_WIDTH;
    if (left < margin) left = margin;
    if (left + MENU_WIDTH > viewportW - margin) left = viewportW - margin - MENU_WIDTH;

    let top = rect.bottom + gap;
    if (top + menuH > viewportH - margin && rect.top - gap - menuH > margin) {
      top = rect.top - gap - menuH; // 下方放不下,翻到上方
    }
    setPos({ left, top });
  }, []);

  React.useLayoutEffect(() => {
    if (!open) return;
    layout();
  }, [open, moveOpen, layout]);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (e.target instanceof Element) {
        if (rootRef.current?.contains(e.target)) return;
        if (menuRef.current?.contains(e.target)) return;
      }
      setOpen(false);
      setMoveOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setMoveOpen(false);
      }
    };
    const onScroll = () => {
      setOpen(false);
      setMoveOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/memos/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "操作失败");
      setOpen(false);
      setMoveOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const togglePin = () => void patch({ pinned: !pinned });

  const menu = open
    ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="笔记操作"
          className="fixed z-(--ll-z-overlay) w-40 rounded-sm border border-pencil-mark/40 bg-slip py-1 shadow-[var(--ll-shadow-loose)]"
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0 }}
        >
          {moveOpen ? (
            <div className="max-h-52 overflow-y-auto">
              <button
                type="button"
                role="menuitem"
                onClick={() => setMoveOpen(false)}
                className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-pencil-text hover:bg-pencil-mark/10"
              >
                ← 返回
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!spaceId}
                onClick={() => void patch({ space: "" })}
                className="font-body block w-full px-3 py-1.5 text-start text-[0.8rem] text-ink hover:bg-pencil-mark/10 disabled:opacity-40"
              >
                移到散页
              </button>
              {books
                .filter((b) => b.id !== spaceId)
                .map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    role="menuitem"
                    onClick={() => void patch({ space: `spaces/${b.id}` })}
                    className="font-body block w-full truncate px-3 py-1.5 text-start text-[0.8rem] text-ink hover:bg-pencil-mark/10"
                  >
                    {b.title}
                  </button>
                ))}
              {books.length === 0 ? (
                <p className="font-body px-3 py-1.5 text-[0.75rem] text-pencil-text">
                  还没有分册,先在侧栏建一个。
                </p>
              ) : null}
            </div>
          ) : (
            <>
              {!compact ? (
                <MenuItem label={pinned ? "取消置顶" : "置顶"} onClick={togglePin} />
              ) : (
                <MenuItem
                  label="编辑"
                  onClick={() => {
                    // Portal 在 body 里；先关菜单再导航，避免过渡期间留下游离面板。
                    setOpen(false);
                    router.push(`/note/new?edit=${encodeURIComponent(noteId)}`);
                  }}
                />
              )}
              {/* Phase 35:详情页管理状态贴纸。pick 入口在页面右上角(贴纸本身可点),
                  但窄屏(<1280)贴纸按数量纪律隐藏,所以菜单里始终留一个等价入口。 */}
              {compact ? (
                <MenuItem
                  label={stickerStatus ? "更换贴纸" : "贴一张"}
                  onClick={() => {
                    setOpen(false);
                    window.dispatchEvent(new Event(OPEN_STICKER_PICKER_EVENT));
                  }}
                />
              ) : null}
              <MenuItem label="移至分册" onClick={() => setMoveOpen(true)} />
              {!archived ? (
                <MenuItem label="归档" onClick={() => void patch({ state: "ARCHIVED" })} />
              ) : (
                <MenuItem label="取消归档" onClick={() => void patch({ state: "NORMAL" })} />
              )}
              <div className="my-1 border-t border-line-soft" aria-hidden="true" />
              <MenuItem
                label="删除"
                danger
                onClick={() => {
                  setOpen(false);
                  setConfirmDelete(true);
                }}
              />
            </>
          )}
          {error ? (
            <p className="font-body px-3 py-1 text-[0.72rem] text-red" role="alert">
              {error}
            </p>
          ) : null}
        </div>,
        document.body,
      )
    : null;

  // 触控目标:卡片 44×44(触屏可达,Phase 9b B1);详情页 compact 保持 28px。
  const hit = compact ? "size-7" : "size-11";

  // Phase 29:非 ADMIN 且非作者 —— 菜单里没有任何只读项可用,整组隐藏。
  if (permission === "readonly") return null;

  // 权限判定中:等尺寸空位。卡片上是「图钉 + ⋯」两个触控盒,详情页只有一个 ⋯。
  if (permission === "loading") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "relative flex items-center justify-end opacity-0",
          compact ? "" : "flex-wrap gap-1",
        )}
      >
        {compact ? null : <span className={cn("block", hit)} />}
        <span className={cn("block", hit)} />
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        // 卡片上两个按钮横排(44px 触控盒);极窄的卡放不下时自动折行、靠右
        compact ? "relative" : "relative flex flex-wrap items-center justify-end gap-1",
        compact ? "" : "opacity-45 transition-opacity group-hover/card:opacity-100 focus-within:opacity-100",
        !compact && open ? "opacity-100" : "",
      )}
    >
      {/* 一等动作:图钉(置顶)—— 自绘手绘图钉 SVG,颜色走 --ll-* token(任务 6) */}
      {!compact ? (
        <button
          type="button"
          aria-label={pinned ? "取消置顶" : "置顶"}
          aria-pressed={pinned}
          title={pinned ? "取消置顶" : "置顶"}
          onClick={togglePin}
          disabled={busy}
          className={cn(
            "flex items-center justify-center rounded-sm text-pencil-text hover:bg-pencil-mark/15",
            hit,
            pinned && "text-ink",
          )}
        >
          <PushpinIcon pinned={pinned} size={compact ? 15 : 18} />
        </button>
      ) : null}

      <button
        ref={triggerRef}
        type="button"
        aria-label="更多操作"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className={cn("flex items-center justify-center rounded-sm text-pencil-text hover:bg-pencil-mark/15", hit)}
      >
        {compact ? (
          <span aria-hidden="true" className="text-sm leading-none">⋯</span>
        ) : (
          // 卡片上常驻显示:字体省略号在 45% 透明度下几乎看不见,换手绘 Icon(白名单 icon,
          // 官方 pagination 的省略号同款),与旁边的图钉同一套笔迹
          <Icon name="ellipsis" size={18} />
        )}
      </button>

      {menu}

      {/* 删除确认框同样 portal 到 body:它原来是卡片内联渲染的 fixed 元素,而卡片是 stacking
          context(isolate)—— 排在后面的卡片会整张画在它的遮罩和面板之上(触屏上没有 Esc 可退)。
          卡片 hover 位移(translate)期间它还会被卡片当成包含块,先缩进卡片再弹回视口。 */}
      {confirmDelete
        ? createPortal(<DeleteNoteDialog noteId={noteId} onClose={() => setConfirmDelete(false)} />, document.body)
        : null}
    </div>
  );
}

/**
 * 自绘极简手绘图钉(任务 6,替换 📌 emoji)。
 * 颜色走 currentColor(按钮已用 text-pencil-text / text-ink),
 * 针头填充用 --ll-red(置顶时)与 --ll-pencil(未置顶),线迹带轻微手绘抖动。
 */
function PushpinIcon({ pinned, size = 15 }: { pinned: boolean; size?: number }) {
  const head = pinned ? "var(--ll-red)" : "var(--ll-pencil)";
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className="pointer-events-none shrink-0 overflow-visible"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* 钉头:略歪的扁圆,套印质感 */}
      <path
        d="M8.2 4.1 Q11.9 2.8 15.7 4.3 Q16.4 6.1 15.9 7.4 Q11.9 9.2 8.1 8.1 Q7.2 6.3 8.2 4.1 Z"
        fill={head}
        stroke="currentColor"
      />
      {/* 钉针:下方收尖 */}
      <path d="M11.9 8.2 L12.6 17.6 Q12.7 18.4 12 18.3 Q11.3 18.2 11.4 17.5 Z" fill={head} />
    </svg>
  );
}

function MenuItem({ label, onClick, danger = false }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "font-body block w-full px-3 py-1.5 text-start text-[0.8rem] hover:bg-pencil-mark/10",
        danger ? "text-red" : "text-ink",
      )}
    >
      {label}
    </button>
  );
}

/**
 * 删除笔记确认 —— 全站唯一的非手绘 UI(ia-spec §4):
 * 灰白底、正文字体、红色实心删除钮、默认聚焦取消、无任何手绘元素。
 * 删除成功给 5 秒撤销 toast。
 */
function DeleteNoteDialog({ noteId, onClose }: { noteId: string; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const cancelRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      // 先取内容,给撤销用
      const getRes = await fetch(`/api/memos/${noteId}`);
      const { note } = await getRes.json();
      const res = await fetch(`/api/memos/${noteId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "删除失败");
      onClose();
      showUndoToast(note, router);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-(--ll-z-overlay) flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="删除笔记"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-md bg-[#f2f0eb] p-5 text-ink shadow-xl">
        <h2 className="font-body text-base font-semibold">删除笔记</h2>
        <p className="font-body mt-2 text-sm leading-7">
          删除后可在 5 秒内撤销;超过后不可恢复。确定删除这张笔记?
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
            {busy ? "删除中…" : "删除"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 5 秒撤销 toast ---------- */

interface UndoPayload {
  id: string;
  content: string;
  space?: string;
  pinned?: boolean;
  state?: string;
}

function showUndoToast(note: UndoPayload, router: ReturnType<typeof useRouter>) {
  const host = document.createElement("div");
  host.setAttribute("role", "status");
  host.setAttribute("aria-live", "polite");
  host.style.cssText =
    "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:1100;" +
    "background:#f2f0eb;color:#2a2420;border:1px solid rgba(142,136,127,.5);border-radius:6px;" +
    "padding:10px 14px;font-family:var(--font-ui-stack);font-size:13px;display:flex;gap:12px;align-items:center;" +
    "box-shadow:0 6px 16px rgba(41,39,35,.18);";
  host.textContent = "已删除这张笔记。";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "撤销";
  btn.style.cssText =
    "background:#c2412d;color:#fff;border:0;border-radius:4px;padding:4px 12px;" +
    "font-family:inherit;font-size:13px;cursor:pointer;";
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await fetch("/api/memos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: note.content,
          ...(note.space ? { space: note.space } : {}),
        }),
      });
      host.remove();
      router.refresh();
    } catch {
      btn.textContent = "恢复失败";
    }
  };
  host.appendChild(btn);
  document.body.appendChild(host);

  window.setTimeout(() => host.remove(), 5000);
}
