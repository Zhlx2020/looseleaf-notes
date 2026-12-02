// Phase 13c 验收:C1 编辑/预览字体统一,C2 工具栏去「清批注」。
// 用法: node scripts/verify-phase13c.mjs [port]
import { launch } from "./cdp.mjs";

const port = process.argv[2] ?? "3015";
const base = `http://localhost:${port}`;
const outDir = "docs/phase13c/shots";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};

const cdp = await launch({ width: 1440, height: 1000, port: 9333 });
try {
  await cdp.goto(`${base}/note/new?sample=1`, { waitMs: 2500 });

  // 等示例内容与预览渲染完成(预览容器自身就是 .ll-note-prose,不是后代)
  await cdp.waitFor(`document.querySelector(".ll-editor-area")?.value?.length > 50 && document.querySelector("[data-preview]")?.textContent?.length > 20`);

  // ---- C1:字体/字号/行高对齐 ----
  const styles = await cdp.eval(`(() => {
    const pick = (el) => {
      if (!el) return null;
      const s = getComputedStyle(el);
      return { fontFamily: s.fontFamily, fontSize: s.fontSize, lineHeight: s.lineHeight };
    };
    const ta = document.querySelector(".ll-editor-area");
    const mirror = document.querySelector(".ll-editor-mirror");
    const preview = document.querySelector(".ll-editor-preview.ll-note-prose");
    const p = document.querySelector(".ll-editor-preview.ll-note-prose p");
    return { ta: pick(ta), mirror: pick(mirror), preview: pick(preview), p: pick(p) };
  })()`);

  const norm = (f) => (f ?? "").replace(/\s+/g, " ").trim();
  check("textarea 字体 = 系统字体栈(非 monospace)",
    styles.ta && !styles.ta.fontFamily.includes("monospace") && styles.ta.fontFamily.includes("PingFang"),
    styles.ta?.fontFamily);
  check("mirror 字体 = textarea 字体", norm(styles.mirror?.fontFamily) === norm(styles.ta?.fontFamily));
  check("预览容器字体 = textarea 字体", norm(styles.preview?.fontFamily) === norm(styles.ta?.fontFamily));
  check("预览段落字体 = textarea 字体", norm(styles.p?.fontFamily) === norm(styles.ta?.fontFamily));
  check("预览段落字号 = 17px", styles.p?.fontSize === "17px", styles.p?.fontSize);
  check("预览段落行高 = 32px", styles.p?.lineHeight === "32px", styles.p?.lineHeight);
  check("textarea 字号 = 17px", styles.ta?.fontSize === "17px", styles.ta?.fontSize);
  check("textarea 行高 = 32px", styles.ta?.lineHeight === "32px", styles.ta?.lineHeight);

  // mirror 遮蔽层与 textarea 像素级排版参数一致
  const mirrorBox = await cdp.eval(`(() => {
    const ta = document.querySelector(".ll-editor-area");
    const m = document.querySelector(".ll-editor-mirror");
    const s = getComputedStyle(m);
    const t = getComputedStyle(ta);
    return {
      samePad: s.padding === t.padding,
      sameWrap: s.whiteSpace === t.whiteSpace && s.wordBreak === t.wordBreak && s.overflowWrap === t.overflowWrap,
      sameSpacing: s.letterSpacing === t.letterSpacing,
    };
  })()`);
  check("mirror padding 与 textarea 一致", mirrorBox.samePad);
  check("mirror 换行/字距参数与 textarea 一致", mirrorBox.sameWrap && mirrorBox.sameSpacing);

  // 截图:写入 tab 左右对照
  await cdp.screenshot(`${outDir}/c1-font-parity.png`);

  // ---- C2:工具栏无「清批注」 ----
  const toolbar = await cdp.eval(`(() => {
    const bar = document.querySelector(".ll-editor-toolbar");
    const labels = [...bar.querySelectorAll("button")].map((b) => (b.textContent || b.getAttribute("aria-label") || "").trim());
    return { labels, hasClear: labels.includes("清批注") };
  })()`);
  check("工具栏不再有「清批注」", !toolbar.hasClear, toolbar.labels.join("/"));

  // 截图:工具栏特写(裁顶栏)
  await cdp.eval(`window.scrollTo(0, 0)`);
  const barRect = await cdp.rect(".ll-editor-toolbar");
  await cdp.eval(`window.scrollTo(0, Math.max(0, ${barRect.top} - 40))`);
  await cdp.screenshot(`${outDir}/c2-toolbar.png`);

  // 「阅读」tab 也对齐 17px/32px
  await cdp.eval(`(() => {
    const tab = [...document.querySelectorAll('button[role="tab"]')].find((b) => b.textContent.includes("阅读"));
    tab?.click();
  })()`);
  await cdp.waitFor(`(() => {
    const tabPane = [...document.querySelectorAll('[role="tabpanel"]')].find((p) => p.offsetParent !== null);
    return (tabPane?.querySelector(".ll-note-prose")?.textContent?.length ?? 0) > 50;
  })()`);
  const readStyles = await cdp.eval(`(() => {
    const tabPane = [...document.querySelectorAll('[role="tabpanel"]')].find((p) => p.offsetParent !== null);
    const prose = tabPane?.querySelector(".ll-note-prose");
    const p = prose?.querySelector("p");
    if (!p) return null;
    const s = getComputedStyle(p);
    return { fontSize: s.fontSize, lineHeight: s.lineHeight, fontFamily: s.fontFamily };
  })()`);
  check("阅读 tab 段落字号 = 17px", readStyles?.fontSize === "17px", readStyles?.fontSize);
  check("阅读 tab 段落行高 = 32px", readStyles?.lineHeight === "32px", readStyles?.lineHeight);
  check("阅读 tab 段落字体 = 系统字体栈", readStyles?.fontFamily?.includes("PingFang"), readStyles?.fontFamily);

  // console 无运行错误
  const errors = [];
  await cdp.send("Log.enable");
  cdp.on("Log.entryAdded", (e) => { if (e.entry?.level === "error") errors.push(e.entry.text); });
  await cdp.goto(`${base}/note/new?sample=1`, { waitMs: 2000 });
  check("console 无 error", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  await cdp.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length > 0) process.exit(1);
