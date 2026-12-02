/**
 * 把 CSS 变量解析成实色。
 *
 * 为什么需要:分享图最终是一个**独立 SVG**(再光栅化成 PNG)。
 * SVG 里 `var(--ll-hi)` 这种引用在脱离文档样式后会失效,必须换成实色。
 * 思路与 Looseleaf 上游 `sticker-board` 的 `resolveTokens` 一致:
 * 不另起一套调色板,而是从当前文档的 computed style 读回真实值,保证与页面一致。
 *
 * 这是本轮唯一允许"读 CSS 变量再落成实色"的地方 —— 因为画布/光栅化引擎吃不了变量。
 */

/** 分享图会用到的 paint key(与 src/lib/ink/paint.ts 的 PaintKey 对齐)。 */
const INK_TOKENS = [
  "ink", "ink-soft", "ink-you", "pencil", "pencil-mark", "red", "green", "marker", "hi", "focus",
  "paper", "paper-shade", "slip", "card", "graph", "kraft", "check", "photo", "desk", "desk-deep",
  "rule-blue", "rule-red", "pad", "pad-rule", "check-rule",
  "ink-muted", "pencil-text", "orange-text", "hi-deep", "tape", "tape-edge",
  "tomato", "tangerine", "lemon", "grass", "teal", "sky", "grape", "bubblegum",
  "sticky-yellow", "sticky-green", "sticky-orange", "sticky-pink", "sticky-blue",
] as const;

export type TokenName = (typeof INK_TOKENS)[number];

export interface ShareTokens {
  /** 纸面底色(实色)。 */
  paper: string;
  /** 正文墨色。 */
  ink: string;
  /** 次级正文。 */
  inkSoft: string;
  /** 铅笔灰(时间戳等)。 */
  pencilText: string;
  /** 所有 ink paint key 的实色。 */
  paint: Record<string, string>;
  /** 系统中文正文字体栈 —— SVG 里要显式写死。 */
  fontStack: string;
  /** 等宽字体栈。 */
  monoStack: string;
}

/**
 * 兜底值 = globals.css `:root` 的当前取值。
 * 只在拿不到 computed style 时使用(例如离屏环境),不用于正常路径。
 */
const FALLBACK: Record<string, string> = {
  ink: "#2a2420", "ink-soft": "#4a423b", "ink-you": "#2c4f9e", pencil: "#6b6660", "pencil-mark": "#8e887f",
  red: "#c2412d", green: "#3b7a4b", marker: "#df6b3c", hi: "#f8dc4c", focus: "#2c4f9e",
  paper: "#f8f5ee", "paper-shade": "#ece6da", slip: "#fbf8f1", card: "#fbf6e9", graph: "#f4f7ef",
  kraft: "#dcc8a3", check: "#dfe9d8", photo: "#fffdf6", desk: "#a8c8bb", "desk-deep": "#93b4a7",
  "rule-blue": "#8fb0d4", "rule-red": "#d9776a", pad: "#f8f2de", "pad-rule": "#b2c3dc", "check-rule": "#7fa37c",
  "ink-muted": "#4a433c", "pencil-text": "#5a554e", "orange-text": "#a4502a", "hi-deep": "#a87f0c",
  tape: "rgb(246 244 236 / 0.5)", "tape-edge": "rgb(140 135 120 / 0.35)",
  tomato: "#e8483a", tangerine: "#f59a2f", lemon: "#fbd63a", grass: "#5db85c", teal: "#2fb1a3",
  sky: "#4aa8e8", grape: "#8f6fd6", bubblegum: "#f38bb8",
  "sticky-yellow": "#f7e38a", "sticky-green": "#cfe6a8", "sticky-orange": "#f7c08e",
  "sticky-pink": "#f6b8b0", "sticky-blue": "#bcd8f0",
};

const DEFAULT_FONT_STACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans CJK SC", sans-serif';
const DEFAULT_MONO_STACK = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** 读一个 CSS 变量并落到实色;失败时回退。 */
function readVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const raw = style.getPropertyValue(`--ll-${name}`).trim();
  return raw || fallback;
}

/**
 * 从当前文档解析 token。必须在浏览器里调用。
 * @param root 取哪一层 computed style —— 默认 documentElement,与页面一致。
 */
export function resolveShareTokens(root?: Element | null): ShareTokens {
  const el = root ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!el || typeof getComputedStyle === "undefined") {
    return {
      paper: FALLBACK.paper,
      ink: FALLBACK.ink,
      inkSoft: FALLBACK["ink-soft"],
      pencilText: FALLBACK["pencil-text"],
      paint: { ...FALLBACK },
      fontStack: DEFAULT_FONT_STACK,
      monoStack: DEFAULT_MONO_STACK,
    };
  }

  const style = getComputedStyle(el);
  const paint: Record<string, string> = {};
  for (const key of INK_TOKENS) paint[key] = readVar(style, key, FALLBACK[key] ?? FALLBACK.ink);

  return {
    paper: paint.paper,
    ink: paint.ink,
    inkSoft: paint["ink-soft"],
    pencilText: paint["pencil-text"],
    paint,
    fontStack: style.getPropertyValue("--font-ui-stack").trim() || DEFAULT_FONT_STACK,
    monoStack: style.getPropertyValue("--font-mono").trim() || DEFAULT_MONO_STACK,
  };
}

const VAR_RE = /var\(--ll-([a-z0-9-]+)(?:\s*,\s*([^)]+))?\)/g;

/**
 * 把一段 SVG 片段里的 `var(--ll-*)` 全部替换成实色。
 * 同时处理 `--ll-blend`(mix-blend-mode 的值)。
 */
export function resolveTokens(markup: string, tokens: ShareTokens): string {
  return markup.replace(VAR_RE, (_all, name: string, fallback?: string) => {
    if (name === "blend") return "multiply";
    return tokens.paint[name] ?? fallback?.trim() ?? tokens.ink;
  });
}
