"use client";

/**
 * 笔记导出 —— 只导出当前已经渲染在页面上的 `article`，复用浏览器里正在使用的
 * 构建后 CSS（Tailwind / note.css / globals.css 都已经在 cssRules 里展开）。
 *
 * 不在服务端重新渲染内容：导出内容来自当前已可见的笔记，权限与页面完全一致；
 * Memos 的 PAT 只在 BFF，前端没有任何服务端凭据。
 */

const EXPORT_CSS_START = "/* ---- note export: shared styles ---- */";
const EXPORT_CSS_END = "/* ---- note export: end shared styles ---- */";
const EXPORT_BASE_CSS = `
/* 导出页自己的盒模型：article 直接落在 body 上，保留原纸面与正文排版。 */
html { background: var(--ll-desk, #e9e3d6); }
body { margin: 0; padding: 24px 12px; font-family: var(--font-ui-stack); }
body > article { margin: 0 auto; max-width: 48rem; }

/* 手绘 SVG 的滤镜 / 图案定义住在 body 的 [data-ll-defs] 里，
   脱离页面上下文后必须跟着 article 一起走。 */
[data-ll-defs] { position: absolute !important; width: 0 !important; height: 0 !important; overflow: hidden !important; }

/* 操作区是页面交互件，不属于笔记主体。 */
article button { display: none !important; }

`;

/** 剥掉页面级 @media print：它假设整页包含顶栏 / desk，导出文档里会把纸面也洗白。 */
function stripMediaPrint(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const match = /@media\s+print\s*\{/gi.exec(css.slice(i));
    if (!match || match.index === undefined) {
      out += css.slice(i);
      break;
    }
    const start = i + match.index;
    const bodyStart = start + match[0].length;
    out += css.slice(i, start);
    let depth = 1;
    let j = bodyStart;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") depth -= 1;
      // 跳过字符串里的花括号，避免误算嵌套深度。
      if (css[j] === '"' || css[j] === "'") {
        const quote = css[j];
        j += 1;
        while (j < css.length && css[j] !== quote) j += 1;
      }
      j += 1;
    }
    i = j;
  }
  return out;
}

/** 收集某个样式表里所有可读取的规则，包括 @media / @supports 内部。 */
function collectRules(rules: CSSRuleList, out: string[]): void {
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    out.push(rule.cssText);
    const nested = (rule as CSSGroupingRule).cssRules;
    if (nested && typeof nested === "object") collectRules(nested, out);
  }
}

/**
 * 读取当前文档真正生效的构建后 CSS；保留 @keyframes / @media / @font-face / CSS 变量。
 * Next 生产构建把 CSS 拆成多张 <link>；这里逐张 fetch 原文再内联，
 * 而不是碰 cssRules —— Next 的 CSS chunk 在部分浏览器里访问 cssRules 会抛 SecurityError。
 */
async function collectDocumentCss(): Promise<string> {
  const parts: string[] = [`${EXPORT_CSS_START}\n${EXPORT_BASE_CSS}`];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      if (rules && rules.length > 0) {
        collectRules(rules, parts);
      } else if (sheet.href) {
        const res = await fetch(sheet.href, { credentials: "omit" });
        if (res.ok) parts.push(await res.text());
      }
    } catch {
      // cssRules 不可读时退回 fetch 原文本，保证同源资源仍被内联。
      if (sheet.href) {
        try {
          const res = await fetch(sheet.href, { credentials: "omit" });
          if (res.ok) parts.push(await res.text());
        } catch {
          /* 跨域样式表与本笔记无关 */
        }
      }
    }
  }
  // 只取笔记 article，不能把整页 @media print 规则带进导出文档 —— 那会把
  // 纸底、马克笔标题垫底、高亮底色、贴纸一并打印/显示成白色。
  // Turbopack 会把 @media print 压成单行，因此不能靠 `\n}` 作为结束标记。
  const exported = stripMediaPrint(parts.join("\n"))
    // Turbopack 会把 cssRules 拍平成普通规则并丢掉 @media 外壳；
    // 这些 !important 洗白规则在屏幕态也生效，必须按原文特征剔除。
    .replace(/html,\s*body,\s*\.ll-desk\s*\{[^}]*background[^}]*\}/g, "")
    .replace(/\.ll-desk\s*\{[^}]*background-image:\s*none[^}]*\}/g, "")
    .replace(/\.ll-paper::before,\s*\.ll-face\s*\{[^}]*\}/g, "")
    .replace(/\.ll-marker-pad[^{]*\{[^}]*background:\s*transparent[^}]*\}/g, "");
  // 如果浏览器把 CSSOM 拍平（cssRules 里 @media print 的子规则顶层可读），
  // 上面按原文剔除会漏掉纸底规则；在末尾补回同一条，保证导出仍保留纸感。
  const paperPaint = `
  .ll-paper::before {
    background-color: var(--ll-stock, var(--ll-paper)) !important;
    background-image: linear-gradient(color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent), color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent)),
      var(--ll-tex-paper, var(--ll-tex-fibre, var(--ll-tex-relief, var(--ll-tex-cloud))), var(--ll-paper-light) !important;
    background-size: 100% 100%, var(--ll-tex-paper-size, 240px 240px, 192px 192px, 720px 720px), 100% 100% !important;
    background-position: 0 0, var(--ll-tex-paper-pos, 0 0, 0 0, 0 0), 0 0 !important;
  }
  .ll-note-title.ll-marker-pad {
    background-color: color-mix(in srgb, var(--ll-hi-select) 38%, transparent) !important;
  }
  `;
  // 导出文档自带精简 print 规则（隐藏交互件、设置页边距），放在所有页面样式之后。
  return `${exported}\n${paperPaint}\n@media print {\n  html, body { background: #fff !important; padding: 0 !important; }\n  body > article { max-width: none !important; }\n  [data-slot="tape"], [data-slot="fastener"], [data-slot="sticker"], article button { display: none !important; }\n  [data-slot="code-block-pre"] { white-space: pre-wrap !important; overflow: visible !important; max-height: none !important; }\n  @page { margin: 18mm 16mm; }\n}\n${EXPORT_CSS_END}`;
}

/** 手绘批注 / 纸面纹理依赖这些 SVG <defs>；没有它们导出文件会变成灰色方块。 */
function collectInkDefs(): string {
  return Array.from(document.querySelectorAll("svg[data-ll-defs]"))
    .map((node) => node.outerHTML)
    .join("\n");
}

/**
 * 只保留笔记主体。操作按钮、状态贴纸、胶带这些交互/装饰件在屏幕上有用，
 * 导出文件里既不该出现，也不该留下“导出 HTML”这类文案。
 */
function noteBody(article: HTMLElement): string {
  const clone = article.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('button, [data-slot="tape"], [data-slot="fastener"], [data-slot="sticker"]').forEach((el) => el.remove());
  return clone.outerHTML;
}

/** 图片保留站内绝对 URL：离线打开也能从应用服务取到，不把 PAT 写进文件。 */
function absoluteUrls(html: string): string {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return html.replace(/\b(src|href)="\/(?!\/)/g, (_m, attr: string) => `${attr}="${origin}/`);
}

export interface NoteExportDocument {
  html: string;
  title: string;
}

/** 生成完整 HTML 文档字符串（HTML 下载与 PDF 打印窗口共用）。 */
export async function buildNoteExportDocument(article: HTMLElement, title?: string): Promise<NoteExportDocument> {
  const noteTitle = (title || article.querySelector("h1")?.textContent || "笔记").trim();
  const body = absoluteUrls(noteBody(article));
  const defs = absoluteUrls(collectInkDefs());
  const css = await collectDocumentCss();
  // 不托管在任何站点上的独立文件一律用 UTF-8；CSS 已内联，字体走 /fonts/* 绝对链接。
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(noteTitle)}</title>
<style>${css}</style>
</head>
<body>
${defs}
${body}
</body>
</html>
`;
  return { html, title: noteTitle };
}

/** 触发浏览器下载单文件 HTML。 */
export async function downloadNoteHtml(article: HTMLElement, noteId: string, title?: string): Promise<void> {
  const { html } = await buildNoteExportDocument(article, title);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `note-${noteId}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 下载被浏览器接管即可释放；留一点缓冲兼容慢速环境。
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * PDF：走浏览器打印管线，不引入重型依赖、不生成服务端文件。
 *
 * 打印窗口写 `about:blank` 再注入同一份文档，避免请求任何带会话的页面；
 * 打印预览里只有 article（外加不可见的 SVG defs），用户选择「另存为 PDF」。
 */
export async function printNotePdf(article: HTMLElement, noteId: string, title?: string): Promise<void> {
  const { html } = await buildNoteExportDocument(article, title);
  const win = window.open("about:blank", "_blank");
  if (!win) {
    // 弹窗被拦截时仍给用户一条可操作的退路：HTML 文件同样能在浏览器里打印成 PDF。
    downloadNoteHtml(article, noteId, title);
    throw new Error("打印窗口被浏览器拦截，已改为下载 HTML；请在浏览器中打开后打印为 PDF");
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  const start = () => {
    win.focus();
    win.print();
  };
  if (win.document.readyState === "complete") {
    // 等一帧让样式与 SVG defs 完成布局。
    win.requestAnimationFrame(start);
  } else {
    win.addEventListener("load", () => win.requestAnimationFrame(start), { once: true });
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[ch];
  });
}
