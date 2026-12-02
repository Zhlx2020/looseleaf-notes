"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

/**
 * 点击大图预览(lightbox,Phase 13b B1)。
 *
 * 正文里的图片(宝丽来照片窗内的 `<img>`)包在这层「可点开」的触发器里:
 * 点击 → 全屏遮罩放大,Esc / 点遮罩 / 关闭钮退出。宝丽来与普通图共用
 * —— render-extra 的 img 映射是同一条路径。
 *
 * - 触发器用 `role="button"` 的 span 而不是 `<button>`:图片可能被 Markdown
 *   链接包着(`[![alt](src)](href)`),button 嵌进 `<a>` 是非法嵌套,SSR 会告警。
 * - 遮罩 z 走 `--ll-z-overlay`(toast 之下、drawer 之上);背景用墨色而不是
 *   纸色 —— 大图预览是「关灯看底片」,不是纸上的一张卡。
 * - 颜色全部走 token(§3.2-6),无硬编码色值。
 * - 只在 open(客户端交互后)才 createPortal,SSR 输出与首帧渲染一致,
 *   无 hydration 风险;打开时锁 body 滚动、焦点落到关闭钮,关闭时还给触发器。
 */
export interface ImageLightboxProps {
  src: string;
  alt: string;
  className?: string;
  children: React.ReactNode;
}

export function ImageLightbox({ src, alt, className, children }: ImageLightboxProps) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLSpanElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  const close = React.useCallback(() => {
    setOpen(false);
    // 焦点还给触发器,读屏/键盘用户回到原位
    triggerRef.current?.focus();
  }, []);

  // Esc 关闭 + 打开期间锁 body 滚动
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close]);

  // 打开时把焦点移进遮罩(关闭钮)
  React.useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  const activate = () => setOpen(true);

  return (
    <>
      <span
        ref={triggerRef}
        role="button"
        tabIndex={0}
        aria-label={alt ? `放大查看:${alt}` : "放大查看图片"}
        aria-haspopup="dialog"
        onClick={activate}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            activate();
          }
        }}
        className={cn("block w-full cursor-zoom-in outline-offset-2 focus-visible:outline", className)}
      >
        {children}
      </span>

      {open
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={alt || "图片预览"}
              onClick={close}
              className="fixed inset-0 z-(--ll-z-overlay) flex flex-col items-center justify-center gap-4 bg-ink/85 p-6"
            >
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                aria-label="关闭大图"
                className="absolute end-5 top-5 flex size-10 items-center justify-center rounded-full bg-paper text-ink shadow-[var(--ll-shadow-hair)] transition-colors duration-(--ll-dur-hover) ease-(--ll-ease-out) hover:bg-slip"
              >
                <Icon name="x" size={18} />
              </button>
              {/* 点图本身不关(和常见 lightbox 一致:拖动看图时不误触)。
                  正文列把小图也拉伸到列宽,大图预览要至少撑到同档宽度(max-w 60rem),
                  否则小图/1px 测试图点开反而「缩水」;max-h 封顶,object-contain 保比例。 */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={alt}
                onClick={(event) => event.stopPropagation()}
                className="h-auto max-h-[85vh] w-full max-w-[min(92vw,60rem)] object-contain shadow-[var(--ll-shadow-hair)]"
              />
              {alt ? (
                <p className="font-body max-w-[80vw] text-center text-sm leading-[1.45] text-paper/85">
                  {alt}
                </p>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
