"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * 正文/标题/预览的中文字体切换。
 *
 * 五款可选,按用途分组:楷(霞鹜文楷默认)、现代(思源黑体 / 思源宋体)、
 * 标题(得意黑)、系统(系统字体栈)。
 *
 * 实现要点:
 * - 持久化 key `ll-cn-font`(取值见 FontValue);layout.tsx 有一段 before-paint 内联
 *   脚本在 React hydration 之前同步 `<html data-font>` 并注入对应 css,避免默认文楷
 *   用户首屏闪回系统字。
 * - 切换动作写 localStorage,并把偏好同步成 `<html data-font>`;globals.css 用
 *   `[data-font="..."] { --font-ui-stack: ... }` 覆盖这一个变量,正文 / 标题 / 预览 /
 *   编辑器(note.css / editor.css / .font-body / --font-sans 及各组件 inline fontFamily)
 *   一处覆盖全局生效。
 * - 按需加载:默认页只注入「当前款 + 文楷回退」的 css;其余各款只在用户**打开面板**
 *   时注入,让五行样张同时真实渲染。浏览器按 unicode-range 只下载样张命中的子集,
 *   不是整族 10MB+ 全量加载。面板收起即卸回仅选中款。
 * - 得意黑只适合标题/短文本:它的样张用短标题「手写的温度」,不拿长段正文做预览;
 *   正文仍可切换,但建议用于短标题。
 */

const STORAGE_KEY = "ll-cn-font";

type FontValue = "wenkai" | "system" | "noto-sans" | "noto-serif" | "smiley";

const DEFAULT_FONT: FontValue = "wenkai";

/** 与 globals.css 的 --font-ui-stack 系统栈一致;用于把系统字当回退链末端。 */
const SYSTEM_STACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans CJK SC", sans-serif';

const WENKAI_CSS = [
  "/fonts/lxgw-wenkai/lxgwwenkai-regular.css",
  "/fonts/lxgw-wenkai/lxgwwenkai-bold.css",
  "/fonts/lxgw-wenkai/lxgwwenkai-light.css",
] as const;

/** 每款新增字体的 css(思源两款各 101 个 unicode-range 子集,400/700 字重)。 */
const FAMILY_CSS: Record<Exclude<FontValue, "system" | "wenkai">, readonly string[]> = {
  "noto-sans": ["/fonts/noto-sans-sc/index.css"],
  "noto-serif": ["/fonts/noto-serif-sc/index.css"],
  smiley: ["/fonts/smiley-sans/index.css"],
};

interface FontOption {
  value: FontValue;
  label: string;
  /** @font-face 里的 family 名;system 为空。 */
  family: string;
  title: string;
  /** 面板样张;得意黑用短标题,避免长段正文观感差。 */
  sample: string;
}

function option(
  value: FontValue,
  label: string,
  family: string,
  title: string,
  sample = "笔记",
): FontOption {
  return { value, label, family, title, sample };
}

const WENKAI = option("wenkai", "霞鹜文楷", "LXGW WenKai", "霞鹜文楷 LXGW WenKai(默认)");
const SYSTEM = option("system", "系统字体", "", "系统字体栈");
const NOTO_SANS = option("noto-sans", "思源黑体", "Noto Sans SC", "思源黑体 Noto Sans SC");
const NOTO_SERIF = option("noto-serif", "思源宋体", "Noto Serif SC", "思源宋体 Noto Serif SC");
const SMILEY = option(
  "smiley",
  "得意黑",
  "Smiley Sans",
  "得意黑 Smiley Sans(仅建议用于标题/短文本)",
  "手写的温度",
);

/** 分组 = 用途。组内顺序即展示顺序。 */
const GROUPS: ReadonlyArray<{ id: string; label: string; options: readonly FontOption[] }> = [
  { id: "kai", label: "楷", options: [WENKAI] },
  { id: "modern", label: "现代", options: [NOTO_SANS, NOTO_SERIF] },
  { id: "display", label: "标题", options: [SMILEY] },
  { id: "system", label: "系统", options: [SYSTEM] },
];

const ALL_OPTIONS: readonly FontOption[] = GROUPS.flatMap((group) => group.options);

const KNOWN = new Set<string>(ALL_OPTIONS.map((item) => item.value));

/** 样张预览用字体栈(与 globals.css 的 [data-font] 覆盖保持一致)。 */
function previewStack(font: FontOption): string {
  if (font.value === "system") return SYSTEM_STACK;
  if (font.value === "wenkai") return `"LXGW WenKai", ${SYSTEM_STACK}`;
  return `"${font.family}", "LXGW WenKai", ${SYSTEM_STACK}`;
}

/** 当前字体实际需要的 css:非文楷字体额外带上文楷,作缺字回退。 */
function requiredCss(font: FontValue): readonly string[] {
  if (font === "system") return [];
  if (font === "wenkai") return WENKAI_CSS;
  return [...FAMILY_CSS[font], ...WENKAI_CSS];
}

/** 面板打开时要用到的全部预览 css(去重后统一注入,让五行样张都真实渲染)。 */
const PREVIEW_CSS = Array.from(
  new Set(ALL_OPTIONS.flatMap((item) => requiredCss(item.value))),
);

/* 外部偏好源。用 useSyncExternalStore(而非 useState + effect 读 localStorage):
   首次客户端渲染就能同步读到持久化值,且不触发 react-hooks/set-state-in-effect。 */
const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function readPreference(): FontValue {
  if (typeof window === "undefined") return DEFAULT_FONT;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored && KNOWN.has(stored) ? (stored as FontValue) : DEFAULT_FONT;
  } catch {
    return DEFAULT_FONT;
  }
}

function getSnapshot() {
  return readPreference();
}

function getServerSnapshot() {
  return DEFAULT_FONT;
}

function ensureFontLinks(hrefs: readonly string[]) {
  for (const href of hrefs) {
    if (document.querySelector(`link[data-font-css][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.fontCss = "true";
    document.head.appendChild(link);
  }
}

/** 只保留当前字体需要的 css(面板预览临时拉进来的会在收起时清掉)。 */
function syncFontLinks(font: FontValue) {
  const want = requiredCss(font);
  document.querySelectorAll<HTMLLinkElement>("link[data-font-css]").forEach((link) => {
    if (!want.includes(link.getAttribute("href") ?? "")) link.remove();
  });
  ensureFontLinks(want);
}

export function FontPicker() {
  const font = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  /* data-font 跟随偏好;打开面板时补齐全部预览 css,收起时卸回「仅选中款」。 */
  React.useEffect(() => {
    const root = document.documentElement;
    if (font === "system") {
      root.removeAttribute("data-font");
    } else {
      root.setAttribute("data-font", font);
    }
    if (open) ensureFontLinks(PREVIEW_CSS);
    else syncFontLinks(font);
  }, [open, font]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const select = (next: FontValue) => {
    setOpen(false);
    if (next === font) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 隐私模式等场景 localStorage 不可写:仍允许本次会话内切换,只是不持久化。
    }
    listeners.forEach((notify) => notify());
  };

  const current = ALL_OPTIONS.find((item) => item.value === font) ?? WENKAI;

  return (
    <div
      ref={rootRef}
      className="fixed bottom-6 start-6 z-(--ll-z-sticky) hidden flex-col items-start gap-1.5 print:hidden sm:flex"
    >
      {open ? (
        <div
          role="group"
          aria-label="正文字体"
          className="w-64 rounded-[3px_10px_5px_12px/10px_4px_12px_5px] bg-slip p-1.5 shadow-[inset_0_0_0_1.5px_var(--ll-pencil-mark),var(--ll-shadow-hair)]"
        >
          <p className="px-2 pb-1 pt-0.5 text-[0.68rem] leading-none tracking-wide text-pencil-text select-none">
            正文字体
          </p>
          <div className="max-h-[min(62vh,26rem)] overflow-y-auto overscroll-contain pe-0.5">
            {GROUPS.map((group) => (
              <div key={group.id} className="pt-1 first:pt-0">
                <p className="flex items-center gap-1.5 px-2 pb-1 pt-0.5 text-[0.6rem] leading-none tracking-[0.2em] text-pencil-text/70 select-none">
                  <span>{group.label}</span>
                  <span aria-hidden="true" className="h-px flex-1 bg-pencil-mark/25" />
                </p>
                {group.options.map((item) => {
                  const active = font === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={active}
                      title={item.title}
                      onClick={() => select(item.value)}
                      onPointerEnter={() => ensureFontLinks(requiredCss(item.value))}
                      onFocus={() => ensureFontLinks(requiredCss(item.value))}
                      className={cn(
                        "flex w-full items-baseline justify-between gap-3 rounded-[2px_6px_3px_7px/7px_2px_7px_3px] px-2 py-1.5 text-start transition-colors duration-(--ll-dur-hover)",
                        active
                          ? "bg-[color-mix(in_srgb,var(--ll-hi)_42%,var(--ll-slip))] text-ink"
                          : "text-pencil-text hover:bg-pencil-mark/10 hover:text-ink",
                      )}
                    >
                      <span className="font-body text-xs leading-none">{item.label}</span>
                      <span
                        aria-hidden="true"
                        className="text-[1.05rem] leading-none text-ink"
                        style={{ fontFamily: previewStack(item) }}
                      >
                        {item.sample}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="px-2 pb-0.5 pt-1 text-[0.66rem] leading-tight text-pencil-text/80 select-none">
            选中即全站生效
          </p>
        </div>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`正文字体:${current.label}`}
        title="切换正文字体"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded-[3px_8px_4px_9px/8px_3px_9px_4px] bg-slip px-2 py-1 shadow-[inset_0_0_0_1.5px_var(--ll-pencil-mark),var(--ll-shadow-hair)] transition-colors duration-(--ll-dur-hover) hover:bg-pencil-mark/10"
      >
        <span className="font-body ps-0.5 text-[0.72rem] leading-none text-pencil-text select-none">
          字体
        </span>
        <span className="font-body text-xs leading-none text-ink">{current.label}</span>
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 12 8"
          className={cn(
            "size-2.5 text-pencil-text transition-transform duration-(--ll-dur-hover)",
            open && "rotate-180",
          )}
        >
          <path
            d="M1.2 1.6Q5.8 5.4 6 5.6Q6.2 5.4 10.8 1.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}
