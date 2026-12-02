import type { Metadata } from "next";
import "./globals.css";
import "./fonts.css";
import { FontPicker } from "@/components/chrome/font-picker";
import { SkipLink } from "@/components/chrome/skip-link";
import { cn } from "@/lib/utils";
import { textureCssVars } from "@/lib/ink/textures";

export const metadata: Metadata = {
  title: "活页纸 —— 手绘笔记",
  description: "功能少、主打手绘风的笔记应用",
};

/**
 * 等宽字体:IBM Plex Mono 已通过 `@fontsource/ibm-plex-mono` vendor
 * (globals.css 顶部 `@import "@fontsource/ibm-plex-mono/500.css"`),
 * `--font-mono` 在 globals.css 的 @theme 里定义。这里不再用 `next/font/google`
 * —— 那会在构建期联网拉 Google Fonts,离线/代理环境直接构建失败(CLAUDE.md §6 P2)。
 *
 * Phase 11a(全局 shell):
 * - skip-link 放主内容前,键盘 Tab 第一站,跳 `#main`(page.tsx 的 <main> 带 tabIndex=-1)
 * - 桌面物件(一枚回形针)落右下角,aria-hidden,只在宽屏(≥1024px)出现,打印隐藏
 *   (官方 DeskObjects 的极简等价;开关在 backlog,不做)
 * - `data-scroll-behavior="smooth"`:Next 路由切换时据此临时关掉平滑滚动(globals.css 开了 scroll-behavior: smooth)
 */
/**
 * fonts2:字体偏好 before-paint 引导。默认霞鹜文楷;在 React hydration 之前就把
 * `<html data-font>` 与对应字体 CSS 挂上,避免默认/已选字体首屏闪回系统字。
 * key 与取值必须与 chrome/font-picker.tsx 的 STORAGE_KEY / FontValue 一致。
 * 只注入「当前款 + 文楷回退」的 css(与 FontPicker 的 requiredCss 一致),
 * 其余字体仍等用户选中(或面板预览)时才加载。
 */
const FONT_BOOTSTRAP = `(function(){var d=document;var v=null;try{v=localStorage.getItem("ll-cn-font")}catch(e){}if(!v)v="wenkai";var wenkai=["/fonts/lxgw-wenkai/lxgwwenkai-regular.css","/fonts/lxgw-wenkai/lxgwwenkai-bold.css","/fonts/lxgw-wenkai/lxgwwenkai-light.css"];var m={wenkai:wenkai,kuaile:["/fonts/zcool-kuaile/400.css"],mashan:["/fonts/ma-shan-zheng/400.css"],longcang:["/fonts/long-cang/400.css"],zhimang:["/fonts/zhi-mang-xing/400.css"],liujian:["/fonts/liu-jian-mao-cao/400.css"],xiaowei:["/fonts/zcool-xiaowei/400.css"],qingke:["/fonts/zcool-qingke-huangyou/400.css"]};if(!m[v]){d.documentElement.removeAttribute("data-font");return}d.documentElement.setAttribute("data-font",v);var hrefs=v==="wenkai"?wenkai:m[v].concat(wenkai);for(var i=0;i<hrefs.length;i++){var l=d.createElement("link");l.rel="stylesheet";l.href=hrefs[i];l.setAttribute("data-font-css","");d.head.appendChild(l)}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    /* before-paint 脚本会在 hydration 前按偏好改写 <html data-font>,
       与 SSR 输出不一致是预期的;suppressHydrationWarning 只抑制该元素自身的属性差异。 */
    <html
      lang="zh-CN"
      data-scroll-behavior="smooth"
      className={cn("h-full antialiased")}
      suppressHydrationWarning
    >
      {/* textureCssVars() 生成的 <style> 必须在 <head> 内。
          直接挂在 <html> 下会触发 React 的「<style> cannot be a child of <html>」
          hydration 警告(dev 左下角 issues 徽章),生产构建不报但仍不合规。 */}
      <head>
        <style dangerouslySetInnerHTML={{ __html: textureCssVars() }} />
      </head>
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: FONT_BOOTSTRAP }} />
        <SkipLink />
        {children}
        <DeskClip />
        <FontPicker />
      </body>
    </html>
  );
}

/** 页角一枚回形针(S6,低优先装饰)。只走 token 色;forced-colors 下由 globals.css 规则隐掉。 */
function DeskClip() {
  return (
    <svg
      data-slot="desk-objects"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      className="pointer-events-none fixed end-6 bottom-6 z-(--ll-z-prop) hidden size-12 opacity-80 lg:block print:hidden"
    >
      <g transform="rotate(28 24 24)" fill="none" stroke="var(--ll-pencil)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M31.5 9.2Q33.8 11.5 33.6 14.6L33.2 33.4Q33 37.3 29.2 37.4Q25.4 37.6 25.1 33.8L25.5 15.3Q25.7 12.6 28.2 12.5Q30.7 12.4 30.8 15.1L30.4 32.2" />
        <path d="M28.6 6.4Q32.2 4.9 35.6 7.5Q38.8 10 38.6 14.2L38.1 34.8Q37.8 41.1 31.5 41.3Q25.1 41.5 24.7 35.2" opacity="0.55" strokeWidth="1.6" />
      </g>
    </svg>
  );
}
