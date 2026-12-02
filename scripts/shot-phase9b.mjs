// Phase 9b 截图:桌面 + 375×812 触屏模拟。
// 用法: node scripts/shot-phase9b.mjs [before|after]   (默认 after)
// CDP 端口用 9471(不是 cdp.mjs 默认的 9333)—— p9a/p9b/p9c 三个 worktree 并行跑无头 Chrome,
// 共用默认端口会连到别人的浏览器上。
import { launch, sleep } from "./cdp.mjs";

const TAG = process.argv[2] ?? "after";
const BASE = "http://localhost:3006";
const OUT = "docs/phase9b/shots";
const CDP_PORT = 9471;

/** 375×812 触屏模拟:移动端视口 + 触控 + 无 hover(hover:none / pointer:coarse)。 */
async function toTouchPhone(c) {
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "hover", value: "none" }, { name: "pointer", value: "coarse" }] });
}

async function toDark(c, width = 1440, height = 1000) {
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
}

const c = await launch({ width: 1440, height: 1000, port: CDP_PORT });
try {
  // 1) 桌面首页(B2 长尾夹、B7 logo、B1 常驻)
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.screenshot(`${OUT}/${TAG}-1-home-desktop.png`);
  console.log("shot: home desktop");

  // B7:logo hover 微歪 —— 真实鼠标移到「活页纸」上
  const logoPt = await c.eval(`(() => { const el = document.querySelector("h1 span"); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: logoPt.x, y: logoPt.y, button: "none" });
  await sleep(400);
  await c.screenshot(`${OUT}/${TAG}-2-logo-hover.png`);
  console.log("shot: logo hover");

  // B3:侧栏纸签 hover ll-swipe —— 鼠标移到「散页」签(未选中)上
  const tabPt = await c.eval(`(() => { const b = [...document.querySelectorAll('nav[aria-label="分册"] button')].find((x) => x.textContent.includes("散页")); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: tabPt.x, y: tabPt.y, button: "none" });
  await sleep(400);
  await c.screenshot(`${OUT}/${TAG}-3-tab-swipe-hover.png`);
  console.log("shot: tab swipe hover");

  // B6:卡片标题 hover text-ink-you —— 鼠标移到第一张笔记卡的标题上
  const titlePt = await c.eval(`(() => { const a = [...document.querySelectorAll("article h2 a")].find((x) => !x.closest("a[href*='new']")); const r = a.getBoundingClientRect(); return { x: r.x + 24, y: r.y + r.height / 2 }; })()`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: titlePt.x, y: titlePt.y, button: "none" });
  await sleep(400);
  await c.screenshot(`${OUT}/${TAG}-4-title-ink-you.png`);
  console.log("shot: card title hover");

  // B4 + B5:详情页 H1 垫底 + TOC hover。找一篇带 ≥2 个 H2 的笔记(有目录)
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4, button: "none" });
  // 找一篇真有 H2 的:直接试几个 href
  let richHref = null;
  for (const h of await c.eval(`[...new Set([...document.querySelectorAll("article a[href^='/note/']")].map((a) => a.getAttribute("href")))].slice(0, 12)`)) {
    await c.goto(`${BASE}${h}`, { waitMs: 2500 });
    const has = await c.eval(`document.querySelectorAll('.ll-note-prose h2').length`);
    if (has >= 2) { richHref = h; break; }
  }
  if (richHref) {
    await c.screenshot(`${OUT}/${TAG}-5-note-h1-marker.png`);
    console.log("shot: note H1 marker pad", richHref);
    // B5:TOC hover
    const tocPt = await c.eval(`(() => { const a = document.querySelector('nav[aria-label="本篇目录"] a'); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (tocPt) {
      await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: tocPt.x, y: tocPt.y, button: "none" });
      await sleep(400);
      await c.screenshot(`${OUT}/${TAG}-6-toc-hover.png`);
      console.log("shot: toc hover");
    }
  } else {
    console.log("no rich note with >=2 H2 found for H1/TOC shots");
  }

  // 2) 375×812 触屏首页
  await toTouchPhone(c);
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.screenshot(`${OUT}/${TAG}-7-home-375.png`);
  console.log("shot: home 375 touch");

  // 3) 深色抽查:首页 + 详情页
  await toDark(c);
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.screenshot(`${OUT}/${TAG}-8-home-dark.png`);
  console.log("shot: home dark");
  if (richHref) {
    await c.goto(`${BASE}${richHref}`, { waitMs: 3000 });
    await c.screenshot(`${OUT}/${TAG}-9-note-dark.png`);
    console.log("shot: note dark");
  }
} finally {
  await c.close();
}
