/**
 * 分享图渲染 —— 把一条 memo 画成一张 SVG,再光栅化成 PNG。
 *
 * 为什么走 SVG 而不是直接 canvas 2D:
 * 1. 批注笔迹本来就是 Looseleaf ink 引擎产出的 SVG 路径 —— 直接嵌进来,与页面上看到的一模一样,
 *    不需要为分享图重写一遍笔刷。
 * 2. 文字用 SVG `<text>` 走系统字体,由浏览器排版,中文不会变成豆腐块。
 * 3. 纸纹是 data URI 的 PNG,放进 `<pattern>` 就能平铺,纸感保留。
 *
 * 唯一的坑:SVG 里的 CSS 变量在脱离文档后失效 —— 所以先用 `resolveTokens` 把
 * `var(--ll-*)` 全部换成实色(见 tokens.ts)。
 */

import { inkViewBox } from "@/lib/ink/builder";
import { DEFAULT_KNOBS, runRecipe, type RawFrame } from "@/lib/ink/recipes";
import { circledRecipe } from "@/lib/ink/recipes/circled-ink";
import { highlightRecipe } from "@/lib/ink/recipes/highlight-ink";
import { scribbleRecipe } from "@/lib/ink/recipes/scribble-ink";
import { strikeRecipe } from "@/lib/ink/recipes/strike-ink";
import { lineMetrics, type FontRatios } from "@/lib/ink/recipes/text-marks-ink";
import { underlineRecipe } from "@/lib/ink/recipes/underline-ink";
import { svgMaskDefs, svgPatternDefs } from "@/lib/ink/textures";
import { extractTags, parseBlocks } from "./parse";
import { collectMarks, layoutBlocks, measureText, type FontSpec, type LayoutResult, type LaidLine, type MarkGroup } from "./layout";
import { resolveTokens, type ShareTokens } from "./tokens";

/**
 * 画布尺寸以屏幕详情页为基准(Phase 20 任务 3):
 * 纸宽 = max-w-3xl 768px;左右留白 = sm:px-10 40px;上下 = sm:py-11 44px。
 * 正文列因此是 688px,与屏幕完全一致。
 */
const PAD_X = 40;
const PAD_TOP = 44;
const PAD_BOTTOM = 44;
const CARD_WIDTH = 768;
const INNER_WIDTH = CARD_WIDTH - PAD_X * 2;

/** 屏幕字号折算:标题 clamp 上限 2.35rem,正文 1.02rem,标签行 0.9rem。 */
const TITLE_SIZE = 2.35 * 16;
const BODY_SIZE = 1.02 * 16;
const TAG_SIZE = 0.9 * 16;
const FOOTER_SIZE = 0.78 * 16;
/** 光栅化倍数。2x 保证中文笔画清晰;再高文件会大得离谱。 */
const SCALE = 2;

export interface ShareNoteInput {
  /** 已剥离手绘元数据的正文。 */
  content: string;
  /** 标题覆盖;不传则从正文首行推导。 */
  title?: string;
  /** ISO 时间,画在页脚。 */
  createTime?: string;
  /** 用作 seed,保证同一张图每次生成都一样。 */
  id?: string;
}

const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;"),
  );

const attrFont = (family: string): string => family.replace(/"/g, "&quot;");

const round = (v: number): number => Math.round(v * 100) / 100;

/** 把一帧 ink 包成可定位的嵌套 `<svg>`。 */
function frameSvg(frame: RawFrame, x: number, y: number): string {
  const pad = frame.pad;
  const w = frame.w + pad * 2;
  const h = frame.h + pad * 2;
  const parts = frame.layers.map((name) => frame.parts[name] ?? "").join("");
  if (!parts) return "";
  return `<svg x="${round(x - pad)}" y="${round(y - pad)}" width="${round(w)}" height="${round(h)}" viewBox="${inkViewBox(frame)}" preserveAspectRatio="none" overflow="visible">${parts}</svg>`;
}

interface MarkParams {
  fs: number;
  base: number;
  xh: number;
  cap: number;
  desc: number;
  ch: number;
  first: boolean;
  last: boolean;
  n: number;
}

function paramsFor(
  rect: { height: number },
  fs: number,
  ratios: FontRatios,
  first: boolean,
  last: boolean,
  n: number,
  box = false,
): MarkParams {
  const h = box ? Math.min(rect.height, Math.round((ratios.asc + ratios.desc) * fs)) : rect.height;
  return { ...lineMetrics(h, fs, ratios), first, last, n };
}

/** 生成一组批注的 SVG(每个矩形一帧)。 */
function markSvg(group: MarkGroup, ratios: FontRatios, seed: string): string {
  const n = group.rects.length;
  let out = "";
  group.rects.forEach((rect, i) => {
    if (rect.width < 1 || rect.height < 1) return;
    const first = i === 0;
    const last = i === n - 1;
    const box = group.kind === "circle";
    const params = paramsFor(rect, group.fontSize, ratios, first, last, n, box);
    const req = {
      box: { w: rect.width, h: rect.height },
      tier: "hi" as const,
      density: "comfortable" as const,
      dir: "ltr" as const,
      knobs: DEFAULT_KNOBS,
    };
    let frame: RawFrame | null = null;

    if (group.kind === "highlight") {
      frame = runRecipe(highlightRecipe, {
        ...req,
        params: { ...params, tone: "yellow", fat: 1, cover: "full" },
        seed: `${seed}:hl:${i}`,
      });
    } else if (group.kind === "underline") {
      frame = runRecipe(underlineRecipe, {
        ...req,
        params: { ...params, kind: "single", tone: "ink", weight: "regular" },
        seed: `${seed}:ul:${i}`,
      });
    } else if (group.kind === "circle") {
      frame = runRecipe(circledRecipe, {
        ...req,
        params: { ...params, shape: "circle", tone: "ink", weight: "regular", bleed: 2 },
        seed: `${seed}:ci:${i}`,
      });
    } else if (group.kind === "scribble") {
      frame = runRecipe(scribbleRecipe, {
        ...req,
        params: { ...params, tone: "ink", weight: "regular" },
        seed: `${seed}:sc:${i}`,
      });
    } else if (group.kind === "strike") {
      frame = runRecipe(strikeRecipe, {
        ...req,
        params: { ...params, kind: "single", tone: "red", weight: "regular" },
        seed: `${seed}:st:${i}`,
      });
    }

    if (frame) out += frameSvg(frame, rect.x, rect.top);
  });
  return out;
}

interface TextLineStyle {
  /** 粗体字的颜色(屏幕 strong 是 ink,比正文 ink-soft 深一档)。 */
  boldFill?: string;
  /** 内联链接(含 #标签)的颜色。 */
  linkFill?: string;
  /** 链接是否画下划线(正文标签画,标题不画)。 */
  underlineLinks?: boolean;
  /** 行内代码底色;不传就不画。 */
  codeFill?: string;
}

function textLineSvg(line: LaidLine, fill: string, style: TextLineStyle = {}): string {
  let out = "";
  for (const atom of line.atoms) {
    if (!atom.text.trim()) continue;
    const isLink = !!atom.style.link;
    const atomFill = isLink
      ? (style.linkFill ?? fill)
      : atom.style.bold
        ? (style.boldFill ?? fill)
        : fill;
    const fam = attrFont(atom.font.family);
    const weight = atom.font.weight >= 600 ? ` font-weight="${atom.font.weight}"` : "";
    const italic = atom.font.italic ? ` font-style="italic"` : "";

    // 行内代码:屏幕是 pencil-mark 14% 的圆角底(§3.2-4 安静的底色)。
    if (atom.style.code && style.codeFill) {
      const pad = 2;
      out += `<rect x="${round(atom.x - pad)}" y="${round(line.baseline - atom.font.size * 0.88)}" width="${round(atom.width + pad * 2)}" height="${round(atom.font.size * 1.16)}" rx="3" fill="${style.codeFill}" opacity="0.14"/>`;
    }

    out += `<text x="${round(atom.x)}" y="${round(line.baseline)}" font-family="${fam}" font-size="${round(atom.font.size)}"${weight}${italic} fill="${atomFill}" xml:space="preserve">${esc(atom.text)}</text>`;

    // 链接下划线:屏幕 1.5px / offset 0.28em / skip-ink none。
    if (isLink && style.underlineLinks) {
      const y = round(line.baseline + atom.font.size * 0.28);
      out += `<line x1="${round(atom.x)}" x2="${round(atom.x + atom.width)}" y1="${y}" y2="${y}" stroke="${atomFill}" stroke-width="1.5"/>`;
    }
  }
  return out;
}

/**
 * 标题(含马克笔垫底) —— 对齐屏幕 `.ll-note-title ll-marker-pad`:
 * ink-you 蓝色、700、line-height 1.15、每行一块极淡的黄色横扫。
 * 屏幕在 Phase 13b B4 已去掉标题下的手绘横线,分享图也去掉(原先的 titleRule)。
 */
function titleSvg(layout: LayoutResult, textFill: string, padFill: string): string {
  let pads = "";
  let text = "";
  for (const block of layout.blocks) {
    for (const line of block.lines) {
      const last = line.atoms[line.atoms.length - 1];
      const width = last ? last.x + last.width : 0;
      if (width <= 0) continue;
      pads += `<rect x="-2" y="${round(line.top + 3)}" width="${round(width + 4)}" height="${round(line.height - 6)}" rx="5" fill="${padFill}" opacity="0.24"/>`;
      text += textLineSvg(line, textFill, { boldFill: textFill, linkFill: textFill });
    }
  }
  return pads + text;
}

/**
 * 标题下的标签行 —— 对齐屏幕 `.ll-note-tags`:ll-link 蓝色、700、1.5px 下划线、
 * 标签之间 16px、超宽自动折行。
 */
function tagsSvg(tags: string[], tokens: ShareTokens): { svg: string; height: number } {
  if (tags.length === 0) return { svg: "", height: 0 };

  const font: FontSpec = { family: tokens.fontStack, size: TAG_SIZE, weight: 700 };
  const gap = 16;
  const lineHeight = 22;
  const fill = tokens.paint["ink-you"] ?? tokens.ink;

  let out = "";
  let x = 0;
  let row = 0;
  for (const tag of tags) {
    const width = measureText(tag, font);
    if (x > 0 && x + width > INNER_WIDTH) {
      x = 0;
      row += 1;
    }
    const baseline = round(row * lineHeight + TAG_SIZE);
    out += `<text x="${round(x)}" y="${baseline}" font-family="${attrFont(tokens.fontStack)}" font-size="${round(TAG_SIZE)}" font-weight="700" fill="${fill}" xml:space="preserve">${esc(tag)}</text>`;
    out += `<line x1="${round(x)}" x2="${round(x + width)}" y1="${round(baseline + TAG_SIZE * 0.28)}" y2="${round(baseline + TAG_SIZE * 0.28)}" stroke="${fill}" stroke-width="1.5"/>`;
    x += width + gap;
  }

  return { svg: out, height: (row + 1) * lineHeight };
}

/** `2026-11-30T07:47:43Z` -> `2026-11-30 15:47`(本地时区,与详情页页脚一致)。 */
function formatStamp(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 字数:与详情页同口径 —— 剥掉批注标签与空白后按码点数。 */
function countCharacters(markdown: string): number {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "");
  return [...text.replace(/\s+/g, "")].length;
}

export interface RenderedShare {
  svg: string;
  width: number;
  height: number;
}

/**
 * 生成分享图 SVG(不涉及 DOM 光栅化,便于单测)。
 */
export function renderShareSvg(
  note: ShareNoteInput,
  tokens: ShareTokens,
  images?: Record<string, string>,
): RenderedShare {
  const seed = note.id ?? "share";
  const content = note.content ?? "";

  // 标题:显式传入优先;否则取首行(去掉 `#`)
  let title = note.title?.trim();
  let body = content;
  if (!title) {
    const lines = content.split("\n");
    const idx = lines.findIndex((l) => l.trim());
    if (idx >= 0) {
      title = lines[idx].trim().replace(/^#{1,6}\s+/, "").trim();
      body = lines
        .filter((_, i) => i !== idx)
        .join("\n")
        .replace(/^\n+/, "");
    } else {
      title = "无标题";
      body = "";
    }
  }
  if (!title) title = "无标题";

  const blocks = parseBlocks(body);

  // 标题也走排版引擎:长标题会换行,不会溢出画布被裁掉。
  // 字号/行高/字重/颜色对齐屏幕 `.ll-note-title`(2.35rem / 1.15 / 700 / ink-you)。
  const titleLayout = layoutBlocks(
    [{ kind: "heading", level: 1, runs: [{ text: title, style: {} }] }],
    {
      width: INNER_WIDTH,
      fontStack: tokens.fontStack,
      monoStack: tokens.monoStack,
      bodySize: TITLE_SIZE,
      lineHeight: 1.15,
      headingSize: TITLE_SIZE,
      headingSizes: { 1: TITLE_SIZE },
      headingLineHeight: 1.15,
      headingWeight: 700,
      listIndent: 0,
    },
  );
  const titleHeight = titleLayout.height;

  // 正文排版数值 = 屏幕 note.css:16.32px / 1.85,h2 25.6 / h3 20.8 / h4-h6 16.32,行高 1.7。
  const layout = layoutBlocks(blocks, {
    width: INNER_WIDTH,
    fontStack: tokens.fontStack,
    monoStack: tokens.monoStack,
    bodySize: BODY_SIZE,
    lineHeight: 1.85,
    headingSize: 25.6,
    headingSizes: { 1: 24, 2: 25.6, 3: 20.8, 4: BODY_SIZE, 5: BODY_SIZE, 6: BODY_SIZE },
    headingLineHeight: 1.7,
    headingWeight: 600,
    listIndent: 26,
    imageHeight: 448,
    codeSize: 13.5,
    codeLineHeight: 1.7,
    codePadX: 16,
    codePadTop: 34,
    codePadBottom: 14,
  });

  // 标题下的标签行(屏幕 `.ll-note-tags`):mt-4 后接行,再 mt-6 到正文。
  const tags = extractTags(content);
  const tagsMarkup = tagsSvg(tags, tokens);
  const tagsTop = PAD_TOP + titleHeight + 16;
  const bodyTop = tagsMarkup.height > 0 ? tagsTop + tagsMarkup.height + 24 : PAD_TOP + titleHeight + 24;

  const bodyHeight = layout.height;
  const footerGap = 36; // 屏幕 footer mt-9
  const footerTop = bodyTop + bodyHeight + footerGap;
  const footerLineH = 20;
  const height = Math.ceil(footerTop + 12 + footerLineH + PAD_BOTTOM);

  const marks = collectMarks(layout);
  const under = marks.filter((m) => m.kind === "highlight" || m.kind === "underline");
  const over = marks.filter((m) => m.kind === "circle" || m.kind === "scribble" || m.kind === "strike");

  const underSvg = under.map((m) => markSvg(m, layout.ratios, seed)).join("");
  const overSvg = over.map((m) => markSvg(m, layout.ratios, seed)).join("");

  // 正文:文字 + 图片宝丽来 + 手绘分割线 + 列表要点
  // (屏幕 ul=手绘圆点、ol=手绘对勾,Phase 13b render ②)。
  let bodySvg = "";
  for (const block of layout.blocks) {
    if (block.kind === "image") {
      const W = INNER_WIDTH;
      const H = block.height - (block.alt ? 34 : 0); // 屏幕图片框上限 28rem
      const dataUrl = block.src ? images?.[block.src] : undefined;
      const photo = tokens.paint.photo ?? tokens.paper;
      const shade = tokens.paint["paper-shade"] ?? tokens.paper;
      bodySvg += `<g transform="translate(0 ${round(block.top)})">
        <rect x="0" y="0" width="${W}" height="${H}" rx="4" fill="${photo}" stroke="${tokens.paint["pencil-mark"]}" stroke-opacity="0.45"/>
        <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="${shade}"/>`;
      if (dataUrl) {
        bodySvg += `<image x="14" y="14" width="${W - 28}" height="${H - 28}" preserveAspectRatio="xMidYMid meet" href="${dataUrl}"/>`;
      } else {
        bodySvg += `<text x="${W / 2}" y="${round(H / 2)}" text-anchor="middle" font-family="${attrFont(tokens.fontStack)}" font-size="15" fill="${tokens.pencilText}">${esc(block.alt || "图片")}</text>`;
      }
      bodySvg += `</g>`;
      if (block.alt) {
        bodySvg += `<text x="${W / 2}" y="${round(block.top + H + 22)}" text-anchor="middle" font-family="${attrFont(tokens.fontStack)}" font-size="15" fill="${tokens.ink}">${esc(block.alt)}</text>`;
      }
      continue;
    }
    if (block.kind === "code") {
      // 屏幕 CodeBlock:深色底 + 头行(语言)+ 等宽代码。分享图用同一形态,
      // 只是没有交互(copy 按钮/横向滚动),长行由正文宽度自然截断。
      const W = INNER_WIDTH;
      const light = tokens.paper;
      const lang = block.language ?? "text";
      bodySvg += `<rect x="0" y="${round(block.top)}" width="${W}" height="${round(block.height)}" rx="4" fill="${tokens.ink}"/>`;
      bodySvg += `<text x="16" y="${round(block.top + 22)}" font-family="${attrFont(tokens.monoStack)}" font-size="12.5" fill="${light}" opacity="0.66">${esc(lang)}</text>`;
      bodySvg += `<line x1="16" x2="${W - 16}" y1="${round(block.top + 30)}" y2="${round(block.top + 30)}" stroke="${light}" stroke-opacity="0.16" stroke-dasharray="5 4"/>`;
      for (const line of block.lines) {
        bodySvg += textLineSvg(line, light, { boldFill: light, linkFill: light });
      }
      continue;
    }
    if (block.kind === "hr") {
      const y = round(block.top + 10);
      bodySvg += `<path d="M0 ${y} C ${round(INNER_WIDTH * 0.22)} ${y - 1.6}, ${round(INNER_WIDTH * 0.48)} ${y + 1.6}, ${round(INNER_WIDTH * 0.72)} ${y} S ${INNER_WIDTH} ${y - 0.6}, ${INNER_WIDTH} ${y}" fill="none" stroke="${tokens.paint["pencil-mark"]}" stroke-width="1.2" stroke-dasharray="6 5" stroke-linecap="round"/>`;
      continue;
    }

    const first = block.lines[0];
    if (block.quote && first) {
      // 屏幕 Quote 的手绘引号;分享图用同色系的开引号字符近似(不追求笔迹一致)。
      bodySvg += `<text x="-2" y="${round(first.baseline)}" font-family="${attrFont(tokens.fontStack)}" font-size="42" fill="${tokens.paint.marker ?? tokens.pencilText}" opacity="0.7">“</text>`;
    }
    if (block.kind === "list" && first) {
      const mx = 6; // 屏幕 li 要点在正文左缘内约 5px
      const cy = first.baseline - BODY_SIZE * 0.34;
      if (block.ordered) {
        bodySvg += `<path d="M${round(mx - 3)} ${round(cy)} l2.5 2.6 l5.5 -6.2" fill="none" stroke="${tokens.inkSoft}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
      } else {
        bodySvg += `<circle cx="${mx}" cy="${round(cy)}" r="1.7" fill="${tokens.inkSoft}"/>`;
      }
    }
    for (const line of block.lines) {
      const fill = block.kind === "heading" ? tokens.ink : block.quote ? tokens.pencilText : tokens.inkSoft;
      bodySvg += textLineSvg(line, fill, {
        boldFill: tokens.ink,
        linkFill: tokens.paint["ink-you"] ?? tokens.ink,
        underlineLinks: true,
        codeFill: tokens.paint["pencil-mark"],
      });
    }
  }

  // 页脚:屏幕是「上边框 + 时间 · 字数」,左对齐、铅笔灰、12.48px。
  const stamp = formatStamp(note.createTime);
  const footerText = [stamp, `${countCharacters(content)} 字`].filter(Boolean).join(" · ");
  const footerBaseline = round(footerTop + 12 + 14);
  const footer = [
    `<line x1="${PAD_X}" x2="${CARD_WIDTH - PAD_X}" y1="${round(footerTop)}" y2="${round(footerTop)}" stroke="${tokens.paint["pencil-mark"]}" stroke-opacity="0.55" stroke-width="1"/>`,
    `<text x="${PAD_X}" y="${footerBaseline}" font-family="${attrFont(tokens.fontStack)}" font-size="${round(FOOTER_SIZE)}" fill="${tokens.pencilText}">${esc(footerText)}</text>`,
  ].join("");

  const maskDefs = svgMaskDefs({ kinds: ["felt", "marker", "graphite", "waxy", "stamp"] });
  // 纸纹对齐屏幕 Paper stock="paper"(cold tooth = fibre + relief + cloud)。
  // 顺序按 CSS background-image 的叠放:fibre 最上,relief 中,cloud 最下。
  const patternDefs = svgPatternDefs({ tiles: ["fibre", "relief", "cloud"] });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${height}" viewBox="0 0 ${CARD_WIDTH} ${height}">
<defs>
${maskDefs}
${patternDefs}
<linearGradient id="ll-share-sheen" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#ffffff" stop-opacity="0.34"/>
  <stop offset="0.42" stop-color="#ffffff" stop-opacity="0"/>
  <stop offset="1" stop-color="#3a2c1e" stop-opacity="0.035"/>
</linearGradient>
</defs>
<rect width="${CARD_WIDTH}" height="${height}" fill="${tokens.paper}"/>
<rect width="${CARD_WIDTH}" height="${height}" fill="url(#ll-tex-cloud)"/>
<rect width="${CARD_WIDTH}" height="${height}" fill="url(#ll-tex-relief)"/>
<rect width="${CARD_WIDTH}" height="${height}" fill="url(#ll-tex-fibre)"/>
<rect width="${CARD_WIDTH}" height="${height}" fill="url(#ll-share-sheen)"/>
<g transform="translate(${PAD_X} ${PAD_TOP})">
  ${titleSvg(titleLayout, tokens.paint["ink-you"] ?? tokens.ink, tokens.paint.hi)}
</g>
${tagsMarkup.height > 0 ? `<g transform="translate(${PAD_X} ${round(tagsTop)})">${tagsMarkup.svg}</g>` : ""}
<g transform="translate(${PAD_X} ${round(bodyTop)})">
  ${underSvg}
  ${bodySvg}
  ${overSvg}
</g>
${footer}
</svg>`;

  return { svg: resolveTokens(svg, tokens), width: CARD_WIDTH, height };
}

/** 光栅化:SVG → PNG Blob。 */
export async function rasteriseShare(rendered: RenderedShare): Promise<Blob> {
  if (typeof document === "undefined") throw new Error("分享图只能在浏览器里生成");

  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`;
  const img = new Image();
  img.decoding = "sync";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("分享图 SVG 光栅化失败"));
    img.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(rendered.width * SCALE);
  canvas.height = Math.round(rendered.height * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建画布上下文");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("分享图 PNG 编码失败");
  return blob;
}
