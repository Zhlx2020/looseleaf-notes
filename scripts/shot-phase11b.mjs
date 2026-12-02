// Phase 11b 排版与渲染对齐:截图 + 计算样式断言。
// 用法: node scripts/shot-phase11b.mjs [before|after]
//   before —— 改码前基线,输出到 docs/phase11b/shots/before/
//   after  —— 改码后验收,输出到 docs/phase11b/shots/
import { mkdirSync, writeFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const PHASE = process.argv[2] ?? "after";
const OUT = `C:/Users/zlx/Documents/AIwork/qoder/app-p11b/docs/phase11b/shots${PHASE === "before" ? "/before" : ""}`;
const BASE = "http://localhost:3011";
const NOTE_RICH = "TcvMVr6FCb48fykUERSnps"; // p11b 排版对齐验收:标题/链接/表格/代码块/批注/引用/待办
const NOTE_TASK = "XpejKGENLpkRie4LJiBZtn"; // 批注层验收笔记(Phase 3)
mkdirSync(OUT, { recursive: true });

const consoleMsgs = [];
const c = await launch({ width: 1440, height: 1000 });
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    consoleMsgs.push(`[${p.type}] ${p.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  }
});
c.on("Runtime.exceptionThrown", (p) => {
  consoleMsgs.push(`[exception] ${(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "").slice(0, 300)}`);
});

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

/** 取若干选择器的关键计算样式,打印成一行,便于前后对照。 */
async function styleOf(selector, props) {
  return c.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const cs = getComputedStyle(el);
    const out = {};
    for (const k of ${JSON.stringify(props)}) out[k] = cs[k];
    return out;
  })()`);
}

/** 元素局部放大截图(2x)。先把元素滚到视口上部,clip 用视口坐标。 */
async function clipShot(selector, file, pad = 24) {
  const found = await c.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const b = el.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + b.y - 120, left: 0, behavior: 'instant' });
    return true;
  })()`);
  if (!found) {
    console.log(`  (跳过截图,未找到 ${selector})`);
    return false;
  }
  await new Promise((res) => setTimeout(res, 600));
  const r2 = await c.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
  if (!r2) return false;
  const shot = await c.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.max(0, r2.x - pad), y: Math.max(0, r2.y - pad), width: Math.min(r2.w + pad * 2, 1400), height: r2.h + pad * 2, scale: 2 },
  });
  writeFileSync(`${OUT}/${file}`, Buffer.from(shot.data, "base64"));
  return true;
}

try {
  /* ---------- T1 标题层级 / T2 链接 / T5 渲染组件 ---------- */
  await c.goto(`${BASE}/note/${NOTE_RICH}`, { waitMs: 5000 });
  await c.waitFor(`document.querySelector('[data-slot="code-block"]')`, { timeout: 15000 }).catch(() => {});

  const title = await styleOf(".ll-note-title", ["fontSize", "fontWeight", "lineHeight", "color", "fontFamily"]);
  console.log("  H1 .ll-note-title:", JSON.stringify(title));
  check("H1 行高对齐 level2(1.15)", title && parseFloat(title.lineHeight) / parseFloat(title.fontSize) < 1.2, title?.lineHeight);

  const h2 = await styleOf(".ll-note-prose h2", ["fontSize", "lineHeight", "color", "fontWeight"]);
  const h3 = await styleOf(".ll-note-prose h3", ["fontSize", "lineHeight", "color", "fontWeight"]);
  console.log("  h2:", JSON.stringify(h2), " h3:", JSON.stringify(h3));
  check("h2 对齐 level3 尺寸 1.6rem", h2 && Math.abs(parseFloat(h2.fontSize) - 25.6) < 0.5, h2?.fontSize);
  check("h3 对齐 level4 尺寸 1.3rem", h3 && Math.abs(parseFloat(h3.fontSize) - 20.8) < 0.5, h3?.fontSize);

  const link = await styleOf(".ll-note-prose a", ["color", "fontWeight", "textDecorationLine", "textDecorationThickness", "textUnderlineOffset", "textDecorationSkipInk"]);
  console.log("  正文 a:", JSON.stringify(link));
  check("正文链接 700 字重", link && link.fontWeight === "700", link?.fontWeight);
  check("正文链接下划线 1.5px / skip-ink none", link && link.textDecorationThickness === "1.5px" && link.textDecorationSkipInk === "none", `${link?.textDecorationThickness} ${link?.textDecorationSkipInk}`);
  await clipShot(".ll-note-prose p a", "t2-link.png", 20);

  await c.screenshot(`${OUT}/t1-title-h2-h3.png`);
  await c.eval(`window.scrollTo(0, 0)`);
  await clipShot("header h1", "t1-h1.png", 40);

  /* ---------- T3 chips ---------- */
  await c.goto(`${BASE}/?tag=${encodeURIComponent("排版")}`, { waitMs: 4500 });
  const chip = await styleOf("[data-slot='index-card'] a[href*='tag='], article a[href*='tag=']", ["backgroundColor", "boxShadow", "borderRadius", "minHeight", "fontSize", "color", "borderTopWidth", "paddingLeft"]);
  console.log("  tag chip:", JSON.stringify(chip));
  check("chip 无 1px 边框(换铅笔内描边)", chip && chip.borderTopWidth === "0px", chip?.borderTopWidth);
  check("chip 铅笔内描边 inset 1.5px", chip && /inset/.test(chip.boxShadow ?? ""), chip?.boxShadow?.slice(0, 80));
  check("chip 不规则圆角", chip && /3px 8px 4px 9px/.test(chip.borderRadius ?? ""), chip?.borderRadius);
  check("chip slip 纸底", chip && /251, 248, 241/.test(chip.backgroundColor ?? ""), chip?.backgroundColor);
  await clipShot("article a[href*='tag=']", "t3-chip.png", 30);
  await c.screenshot(`${OUT}/t3-timeline.png`);

  /* ---------- T4 hint ---------- */
  await c.goto(`${BASE}/?q=齄瓿鼙鬻`, { waitMs: 4000 });
  const hint = await styleOf("[data-slot='paper'] h2 + p", ["fontSize", "lineHeight", "color"]);
  console.log("  空态 hint:", JSON.stringify(hint));
  check("hint 0.9375rem", hint && Math.abs(parseFloat(hint.fontSize) - 15) < 0.3, hint?.fontSize);
  check("hint 行高 1.45", hint && Math.abs(parseFloat(hint.lineHeight) / parseFloat(hint.fontSize) - 1.45) < 0.05, hint?.lineHeight);
  await c.screenshot(`${OUT}/t4-hint-empty.png`);

  /* ---------- T5 渲染组件 ---------- */
  await c.goto(`${BASE}/note/${NOTE_TASK}`, { waitMs: 4500 });
  await c.waitFor(`document.querySelector('[data-slot="quote-text"] svg')`, { timeout: 10000 }).catch(() => {});
  const quote = await c.eval(`(() => {
    const t = document.querySelector('[data-slot="quote-text"]');
    if (!t) return null;
    const cs = getComputedStyle(t);
    return { fontFamily: cs.fontFamily.slice(0, 50), fontSize: cs.fontSize, lineHeight: cs.lineHeight, color: cs.color, paddingStart: cs.paddingInlineStart };
  })()`);
  console.log("  quote:", JSON.stringify(quote));
  await clipShot('[data-slot="quote"]', "t5-quote.png", 30);

  await c.goto(`${BASE}/note/${NOTE_RICH}`, { waitMs: 4500 });
  await c.waitFor(`document.querySelector('[data-slot="table"]')`, { timeout: 10000 }).catch(() => {});
  const th = await styleOf('[data-slot="table-head"]', ["fontFamily", "fontSize", "fontWeight", "color", "whiteSpace"]);
  const td = await styleOf('[data-slot="table-cell"]', ["fontSize", "whitespace", "whiteSpace", "lineHeight"]);
  console.log("  th:", JSON.stringify(th), " td:", JSON.stringify(td));
  await clipShot('[data-slot="table"]', "t5-table.png", 40);

  const ann = await c.eval(`(() => {
    const out = {};
    for (const slot of ['highlight', 'circled', 'underline', 'strike', 'scribble']) {
      const el = document.querySelector('.ll-note-prose [data-slot="' + slot + '"]');
      if (!el) { out[slot] = null; continue; }
      const cs = getComputedStyle(el);
      out[slot] = { color: cs.color, textDecoration: cs.textDecorationLine, svg: el.querySelectorAll('svg').length };
    }
    return out;
  })()`);
  console.log("  annotations:", JSON.stringify(ann));
  await clipShot(".ll-note-prose [data-slot='highlight']", "t5-annotation.png", 40);
  await c.eval(`window.scrollTo(0, 0)`);
  await c.screenshot(`${OUT}/t5-rich-page.png`);

  /* ---------- T6 其余屏:散页 / 归档 / 搜索 / 分页 ---------- */
  for (const [path, file] of [
    ["/?view=loose", "t6-loose.png"],
    ["/?view=archive", "t6-archive.png"],
    [`/?q=${encodeURIComponent("链接")}`, "t6-search.png"],
    ["/?page=2", "t6-paging.png"],
  ]) {
    await c.goto(`${BASE}${path}`, { waitMs: 4000 });
    await c.screenshot(`${OUT}/${file}`);
  }

  /* ---------- 375 窄屏 ---------- */
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await c.goto(`${BASE}/note/${NOTE_RICH}`, { waitMs: 4500 });
  const h1Mobile = await styleOf(".ll-note-title", ["fontSize", "lineHeight"]);
  console.log("  375 H1:", JSON.stringify(h1Mobile));
  await c.screenshot(`${OUT}/t6-375-note.png`);
  await c.goto(`${BASE}/`, { waitMs: 4500 });
  await c.screenshot(`${OUT}/t6-375-home.png`);

  /* ---------- 深色 ---------- */
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await c.goto(`${BASE}/note/${NOTE_RICH}`, { waitMs: 4500 });
  await c.screenshot(`${OUT}/t6-dark-note.png`);
  await c.send("Emulation.setEmulatedMedia", { features: [] });

  /* ---------- 控制台 ---------- */
  const hydration = consoleMsgs.filter((m) => /hydrat|did not match|Text content|Expected server HTML/i.test(m));
  check("无 hydration mismatch 警告", hydration.length === 0, hydration.join(" | ").slice(0, 200));
  const errors = consoleMsgs.filter((m) => m.startsWith("[exception]") || (m.startsWith("[error]") && !/Download the React DevTools|unstable value|Date\.now/i.test(m)));
  check("无控制台 error/exception", errors.length === 0, errors.join(" | ").slice(0, 300));
  console.log("\n--- console warning/error ---");
  for (const m of consoleMsgs.slice(0, 20)) console.log(m);
} finally {
  await c.close();
}

if (PHASE === "after") {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) process.exit(1);
} else {
  console.log("\n--- 基线完成(不断言) ---");
}
