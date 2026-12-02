/**
 * 画板配色与纸纹。
 *
 * 约束与做法:
 * - 风格宪法 §3.2 第 6 条「禁止硬编码颜色,一律走 CSS 变量」。
 * - 但 `@usememos/canvas` 把颜色写进场景并用 Canvas 2D 绘制,吃不了 `var(--ll-*)`。
 * - 所以这里做一层「CSS 变量 → 实色」的解析:运行时从 computed style 读回真实值,
 *   下面的常量只是拿不到 DOM 时的兜底(取自 globals.css `:root`)。
 *
 * 这样画板纸面与页面纸面**是同一个值**,不会出现两种暖白的接缝。
 *
 * Phase 49:纸纹从「只铺 DOM」升级为「导出位图也合成」。屏幕叠层的参数
 * (`CANVAS_PAPER_TEXTURE`)是唯一事实来源,JSX 与离线合成都从它读取,
 * 避免两处参数漂移。合成必须发生在浏览器端、上传之前(见 docs/phase49/FINDINGS.md)。
 *
 * Phase 52:纸纹层组合回到笔记页纸面的官方构成(fibre + relief + cloud,去掉 p46
 * 临时加的 mottle 大斑点层),瓦片尺寸也回到官方值(240/192/720);
 * 不透明度与混合模式一并收进 `CANVAS_PAPER_TEXTURE`,DOM 叠层不再另写 `opacity-80`。
 * 导出合成按导出倍率铺瓦片,导出图与屏幕的纹理同尺度(见 `CANVAS_EXPORT_SCALE`)。
 */

import { readScenePng, writeScenePng } from "@usememos/canvas";

export interface PenColor {
  id: string;
  label: string;
  /** 兜底实色 = globals.css `:root` 的当前取值。 */
  fallback: string;
  /** 对应的项目 CSS 变量。 */
  cssVar: string;
}

/**
 * 9 色笔。全部映射到项目既有 token(取 --ll-* 印章色系,风格宪法 §3.5):
 * 墨 / 红 / 橙 / 赭 / 绿 / 蓝 / 灰 / 天蓝 / 青绿。
 * 没有荧光色、没有高饱和紫或品红(风格宪法 §3.5 禁用项)。
 *
 * 顺序即快捷键顺序:`1-9` 依次选色。
 */
export const PEN_COLORS: readonly PenColor[] = [
  { id: "ink", label: "墨", fallback: "#2a2420", cssVar: "--ll-ink" },
  { id: "red", label: "红", fallback: "#c2412d", cssVar: "--ll-red" },
  { id: "orange", label: "橙", fallback: "#df6b3c", cssVar: "--ll-marker" },
  { id: "ochre", label: "赭", fallback: "#a87f0c", cssVar: "--ll-hi-deep" },
  { id: "green", label: "绿", fallback: "#3b7a4b", cssVar: "--ll-green" },
  { id: "blue", label: "蓝", fallback: "#2c4f9e", cssVar: "--ll-ink-you" },
  { id: "pencil", label: "灰", fallback: "#6b6660", cssVar: "--ll-pencil" },
  { id: "sky", label: "天蓝", fallback: "#4aa8e8", cssVar: "--ll-sky" },
  { id: "teal", label: "青", fallback: "#2fb1a3", cssVar: "--ll-teal" },
] as const;

/** 画板色板容量:主题 palette 最多放 8 色,这里取前 8,色板 UI 完整展示 9 色。 */
export const PALETTE_SIZE = 8;

/**
 * 笔刷类型。
 *
 * `@usememos/canvas` 的自由笔迹是**单色填充轮廓**(points + pressure → Path2D 填充),
 * 没有「笔种」这个原生概念 —— 它只有 strokeWidth(引擎按 `2 + 3·x` 换算成像素直径)
 * 与 opacity(element.opacity,0-100)两个可调旋钮。
 *
 * 所以笔刷类型 = 把 ink 引擎 `src/lib/ink/pens.ts` 里各笔种的特征(W / alpha)
 * **映射**到这两个旋钮上,做出与名称相符的质感:
 *   - 钢笔 = felt(`W 1.7 / alpha 0.92`)→ 细而实
 *   - 马克笔 = marker(`W 9 / alpha 0.62`)→ 宽而透,重叠处自然加深(真马克笔的行为)
 *   - 铅笔 = pencil(`W 1.5 / graphite`)→ 细而淡,像浅铅
 *   - 毛笔 = felt.brush(`W×2 / alpha 0.9 / 大 taper`)→ 粗而放
 *
 * 这是引擎能力范围内的最大映射,不伪造原生笔种;质感差异由「宽度 × 透明度」剖面承担。
 * 颜色不写死 —— 每笔仍用当前解析出来的色板色(见 `brushStrokeStyle`)。
 */
export type BrushId = "pen" | "marker" | "pencil" | "brush";

export interface BrushPreset {
  id: BrushId;
  label: string;
  hint: string;
  /** 映射自 ink 笔种的基底 strokeWidth(引擎 strokeWidth,非像素)。 */
  baseWidth: number;
  /** 映射自 ink 笔种的 alpha,写成引擎的 element.opacity(0-100)。 */
  opacity: number;
}

export const BRUSHES: readonly BrushPreset[] = [
  { id: "pen", label: "钢笔", hint: "钢笔 · 细而实", baseWidth: 1.2, opacity: 100 },
  { id: "marker", label: "马克笔", hint: "马克笔 · 宽而透", baseWidth: 4, opacity: 55 },
  { id: "pencil", label: "铅笔", hint: "铅笔 · 细而淡", baseWidth: 1, opacity: 46 },
  { id: "brush", label: "毛笔", hint: "毛笔 · 粗而放", baseWidth: 5, opacity: 90 },
] as const;

/** 粗细档位 —— 对笔刷基底宽度的**倍数**(×0.6 / ×1 / ×1.6),不锁定到 1/2/4。 */
export const SIZE_STEPS = [
  { value: 0.6, label: "细" },
  { value: 1, label: "中" },
  { value: 1.6, label: "粗" },
] as const;

/**
 * 把「笔刷 + 粗细倍数 + 已解析色」合成引擎 `setStyle` 的入参。
 * 颜色恒为色板解析出的实色,不在此硬编码(风格宪法 §3.2-6)。
 */
export function brushStrokeStyle(brush: BrushPreset, sizeMult: number, color: string) {
  return {
    strokeColor: color,
    strokeWidth: brush.baseWidth * sizeMult,
    opacity: brush.opacity,
  };
}

/**
 * 图形填充模式。
 *
 * `@usememos/canvas` 原生支持封闭图形填充:shape 工具建元素时读 `style.backgroundColor`,
 * 渲染时 `backgroundColor !== "transparent"` 就 `fill()` —— 所以填充是**引擎一等能力**,
 * 不是二次加工。空心态对应 `backgroundColor = "transparent"`。
 *
 * 填充色板与描边色板**同套**(都取 `PEN_COLORS` 的 9 色),这里只导模式。
 */
export type FillMode = "hollow" | "solid";

export const FILL_MODES: readonly { id: FillMode; label: string; hint: string }[] = [
  { id: "hollow", label: "空心", hint: "空心 · 只描边" },
  { id: "solid", label: "实心", hint: "实心 · 填色" },
];

/** 把填充模式 + 填充色解析成引擎 `backgroundColor`(空心 = "transparent")。 */
export function fillBackground(mode: FillMode, fillColor: string): string {
  return mode === "solid" ? fillColor : "transparent";
}

/** 兜底值(与 globals.css `:root` 一致)。 */
const FALLBACK = {
  paper: "#f8f5ee",
  ink: "#2a2420",
  accent: "#df6b3c",
} as const;

export interface CanvasPalette {
  paper: string;
  ink: string;
  accent: string;
  /** 9 色笔的实色,顺序与 PEN_COLORS 一致。 */
  pens: string[];
  /** 画布文字工具用的字体栈(必须是实字体栈,canvas 不认 var)。 */
  fontFamily: string;
}

function readVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const v = style.getPropertyValue(name).trim();
  return v || fallback;
}

const DEFAULT_FONT =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans CJK SC", sans-serif';

/**
 * 从当前文档解析画板配色。必须在浏览器里调用。
 * 读取失败(离屏 / SSR)时返回兜底值。
 */
export function resolveCanvasPalette(root?: Element | null): CanvasPalette {
  const el = root ?? (typeof document !== "undefined" ? document.documentElement : null);
  const style = el && typeof getComputedStyle !== "undefined" ? getComputedStyle(el) : null;

  const pens = PEN_COLORS.map((c) => (style ? readVar(style, c.cssVar, c.fallback) : c.fallback));

  if (!style) {
    return {
      paper: FALLBACK.paper,
      ink: FALLBACK.ink,
      accent: FALLBACK.accent,
      pens,
      fontFamily: DEFAULT_FONT,
    };
  }

  return {
    paper: readVar(style, "--ll-paper", FALLBACK.paper),
    ink: readVar(style, "--ll-ink", FALLBACK.ink),
    accent: readVar(style, "--ll-marker", FALLBACK.accent),
    pens,
    fontFamily: readVar(style, "--font-ui-stack", DEFAULT_FONT),
  };
}

/** 画布主题(传给 `@usememos/canvas` 的 `theme`)。palette 最多放 8 色。 */
export function canvasThemeOf(palette: CanvasPalette) {
  return {
    paper: palette.paper,
    text: palette.ink,
    selection: palette.accent,
    handle: palette.accent,
    palette: palette.pens.slice(0, PALETTE_SIZE),
  };
}

/* ------------------------------------------------------------------ *
 * 纸纹 —— 屏幕叠层与导出位图同源
 * ------------------------------------------------------------------ */

/**
 * 纸纹的混合模式。CSS `mix-blend-mode` 与 canvas `globalCompositeOperation`
 * 的共用取值(两边都认识的只有这几个)。
 */
export type CanvasPaperBlend = "multiply";

/**
 * 画布纸纹参数。**唯一事实来源**:
 * - `note-canvas.tsx` 的 DOM 叠层从 `canvasPaperTextureStyle()` 取样式;
 * - 保存前的离屏合成从同一份 `layers` / `opacity` / `blend` 取参数。
 *
 * 层的组合与瓦片尺寸**与笔记页纸面一致**(globals.css `.ll-paper::before` 的
 * `ll-tooth-cold`:`--ll-tex-fibre` 240px + `--ll-tex-relief` 192px + `--ll-tex-cloud` 720px)。
 * 官方构成里**没有 mottle** —— 它是 p46 为了「让纹理看得见」临时加的一层
 * 低频斑驳(600px 瓦片),叠上去就是用户看到的**黑褐色大斑点**。
 * p46 的另一个偏差是把瓦片缩到 200/176/640(比站点默认更密),叠 4 层 + opacity 0.8
 * multiply 之后纸面发脏。p52 起回到官方构成。
 *
 * `opacity` 取 1:笔记页纸面没有额外衰减(纹理层直接铺在纸色上),
 * 画板要「与笔记页观感一致」就不该再压一层灰。
 * `blend` 保留 multiply:画板的墨迹画在纹理**下面**,multiply 只压暗、不提亮,
 * 笔迹不会被纹理吃掉(实测墨线最暗值 36,与改前一致)。
 *
 * 层序按 CSS `background-image` 的写法:列表第一项在最上层。
 */
export const CANVAS_PAPER_TEXTURE = {
  /** 纹理整体不透明度(与 DOM 叠层 / 导出合成共用)。 */
  opacity: 1,
  /** 混合模式:CSS `mix-blend-mode` ↔ canvas `globalCompositeOperation`。 */
  blend: "multiply" as CanvasPaperBlend,
  layers: [
    { cssVar: "--ll-tex-fibre", tile: 240 },
    { cssVar: "--ll-tex-relief", tile: 192 },
    { cssVar: "--ll-tex-cloud", tile: 720 },
  ],
} as const;

/**
 * 导出位图的倍率(输出像素 / 场景 CSS px)。
 *
 * 屏幕上的纸纹按 CSS px 铺;导出图是 2 倍设备像素,所以合成纸纹时瓦片也要按
 * 2 倍铺,纹理在导出图里的相对大小才与屏幕一致(否则会细一倍)。
 * 引擎 `exportPng()` 的默认倍率也是 2,这里显式传下去,避免两处默认值漂移。
 */
export const CANVAS_EXPORT_SCALE = 2;

export interface CanvasTextureStyle {
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
  backgroundRepeat: string;
  /** 纹理整体不透明度(与导出合成同源)。 */
  opacity: number;
  /** 混合模式(与导出合成同源)。 */
  mixBlendMode: CanvasPaperBlend;
}

/** DOM 叠层的 inline style —— 由 `CANVAS_PAPER_TEXTURE` 生成,保证与导出一致。 */
export function canvasPaperTextureStyle(): CanvasTextureStyle {
  const layers = CANVAS_PAPER_TEXTURE.layers;
  return {
    backgroundImage: layers.map((l) => `var(${l.cssVar})`).join(", "),
    backgroundSize: layers.map((l) => `${l.tile}px ${l.tile}px`).join(", "),
    backgroundPosition: layers.map(() => "0 0").join(", "),
    backgroundRepeat: layers.map(() => "repeat").join(", "),
    opacity: CANVAS_PAPER_TEXTURE.opacity,
    mixBlendMode: CANVAS_PAPER_TEXTURE.blend,
  };
}

export interface CanvasPaperTextureLayer {
  /** 内联 data URL。只接受 data:,外链纹理可能污染 canvas 并让合成失败。 */
  src: string;
  /** CSS px 平铺尺寸。 */
  tile: number;
}

/** `url("data:...")` → `data:...`;`none` / 外链 / 非法值返回 null。 */
function cssUrlDataSrc(value: string): string | null {
  const v = value.trim();
  if (!v || v === "none") return null;
  const m = /^url\(\s*(['"]?)(.*?)\1\s*\)$/s.exec(v);
  if (!m) return null;
  const src = m[2].trim();
  return src.startsWith("data:") ? src : null;
}

/**
 * 从 CSS 变量读出屏幕同源的纹理(布局里 `textureCssVars()` 注入到 `:root`)。
 * 任何一层解析不到就跳过;全部失败时返回空数组,调用方按原样导出。
 */
export function readCanvasPaperTextures(root?: Element | null): CanvasPaperTextureLayer[] {
  if (typeof document === "undefined" || typeof getComputedStyle === "undefined") return [];
  const el = root ?? document.documentElement;
  const style = getComputedStyle(el);
  const out: CanvasPaperTextureLayer[] = [];
  for (const layer of CANVAS_PAPER_TEXTURE.layers) {
    const src = cssUrlDataSrc(style.getPropertyValue(layer.cssVar));
    if (src) out.push({ src, tile: layer.tile });
  }
  return out;
}

/** 纹理图解码缓存:同一份 data URL 只解码一次(每次保存都要用)。 */
const tileCache = new Map<string, Promise<ImageBitmap>>();

function loadTileBitmap(src: string): Promise<ImageBitmap> {
  let pending = tileCache.get(src);
  if (!pending) {
    pending = fetch(src)
      .then((res) => res.blob())
      .then((blob) => createImageBitmap(blob));
    // 失败不缓存,下次保存还能重试
    pending.catch(() => tileCache.delete(src));
    tileCache.set(src, pending);
  }
  return pending;
}

export interface PaperTextureOptions {
  /**
   * 平铺尺寸倍数,默认 `CANVAS_EXPORT_SCALE`。
   *
   * 导出位图是「场景 CSS px × 导出倍率」的设备像素,而屏幕上瓦片是按 CSS px 铺的;
   * 倍数取导出倍率,纹理在导出图里的**相对大小**才与屏幕一致
   * (取 1 会让导出里的纹理比屏幕细一倍)。
   */
  tileScale?: number;
  /** 纹理整体不透明度,默认与 DOM 叠层一致。 */
  opacity?: number;
}

/**
 * 把纸纹合成到一张已有位图上(原地绘制)。
 *
 * 复刻 DOM 叠层的合成语义:
 * 1. 各纹理按 source-over 叠成一张「纹理层」(background-image 列表第一项在最上层);
 * 2. 整层以 `opacity` × `blend` 压到纸面上 —— 对应 CSS 的
 *    `opacity` + `mix-blend-mode:multiply`,不是每层各乘一次。
 *
 * 返回 false 表示拿不到纹理或 canvas 上下文不可用,调用方应保留原图。
 */
export async function paintPaperTexture(
  canvas: HTMLCanvasElement,
  options: PaperTextureOptions = {},
): Promise<boolean> {
  const layers = readCanvasPaperTextures();
  if (!layers.length) return false;

  let bitmaps: ImageBitmap[];
  try {
    bitmaps = await Promise.all(layers.map((l) => loadTileBitmap(l.src)));
  } catch {
    return false;
  }

  const tileScale = options.tileScale ?? CANVAS_EXPORT_SCALE;
  const opacity = options.opacity ?? CANVAS_PAPER_TEXTURE.opacity;

  const scratch = document.createElement("canvas");
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  const sctx = scratch.getContext("2d");
  if (!sctx) return false;

  // 倒序:列表第一项最后画 → 位于最上层(与 CSS background-image 一致)
  for (let i = layers.length - 1; i >= 0; i--) {
    const bmp = bitmaps[i];
    const tile = layers[i].tile * tileScale;
    const pattern = sctx.createPattern(bmp, "repeat");
    if (!pattern) continue;
    // 纹理资源是 2x 位图(如 fibre 480px 图 → cssWidth 240px),
    // 这里按「平铺尺寸 / 位图原生尺寸」缩放,而不是依赖 cssWidth。
    pattern.setTransform(new DOMMatrix().scale(tile / bmp.width, tile / bmp.height));
    sctx.fillStyle = pattern;
    sctx.fillRect(0, 0, scratch.width, scratch.height);
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.save();
  ctx.globalCompositeOperation = CANVAS_PAPER_TEXTURE.blend;
  ctx.globalAlpha = opacity;
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
  return true;
}

/**
 * 把 `handle.exportPng()` 的产物换成「带纸纹的同尺寸 PNG」。
 *
 * 关键点:场景数据必须跟着像素一起留下 —— 直接 `canvas.toBlob()` 会把
 * 引擎嵌在 PNG 里的 `memos-canvas` zTXt 块丢掉,画板就再也无法读取矢量场景。
 * 所以先 `readScenePng()` 取出场景,再用上游的 `writeScenePng()` 重新编码
 * (截图链路 `exportPng` 内部走的就是同一个函数),像素变、场景不变。
 *
 * 回退策略:场景解析失败 / 纹理缺失 / 解码或编码异常 → 原样返回,不阻塞保存。
 */
export async function exportedPaperPng(
  source: Blob,
  options: PaperTextureOptions = {},
): Promise<Blob> {
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap === "undefined"
  ) {
    return source;
  }
  try {
    const parsed = await readScenePng(source);
    if (!parsed.scene) return source;

    const bmp = await createImageBitmap(source);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bmp.close?.();
      return source;
    }
    ctx.drawImage(bmp, 0, 0);
    bmp.close?.();

    if (!(await paintPaperTexture(canvas, options))) return source;
    return await writeScenePng(canvas, parsed.scene);
  } catch {
    return source;
  }
}

