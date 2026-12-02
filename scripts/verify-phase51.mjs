// Phase 51 验收 —— 首页(滚动行为 / 滚动条 / boil 涂鸦)+ 详情页 H2/H3 官方悬停效果。
// 用真实浏览器(CDP)跑;截图落在 docs/phase51/shots/。
import { launch, sleep } from "./cdp.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = JSON.parse(readFileSync(process.env.PHASE51_STATE ?? join(process.env.TEMP, "phase51-state.json"), "utf8"));
const BASE = process.env.APP_BASE ?? state.base;
const SHOTS = "docs/phase51/shots";
// 连续 launch 要换端口,否则会连到上一个没退出的 Chrome(见记忆:cdp-launch-unique-port)
const PORT = 9341;

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const browser = await launch({ width: 1440, height: 1000, port: PORT, hideScrollbars: false });
  await browser.send("Network.enable");
  // 直接种 session cookie(与登录页下发的同一个 cookie),避免多跑一遍登录表单
  await browser.send("Network.setCookie", {
    name: "ll_session",
    value: state.cookie.split("=")[1],
    domain: "localhost",
    path: "/",
  });

  /* ---------- 1. 首页 ---------- */
  await browser.goto(`${BASE}/`, { waitMs: 2500 });
  await browser.waitFor(`document.querySelector(".ll-timeline-desk") !== null`);

  // 1a. 滚动条:首页隐藏原生细条(html:has(.ll-timeline-desk))
  const scrollbar = await browser.eval(`(() => {
    const html = document.documentElement;
    const cs = getComputedStyle(html);
    return {
      matchesHome: html.matches("html:has(.ll-timeline-desk)"),
      scrollbarWidth: cs.scrollbarWidth,
      gutter: cs.scrollbarGutter,
      delta: window.innerWidth - html.clientWidth,
      scrollY: window.scrollY,
    };
  })()`);
  check("首页:原生滚动条已隐藏", scrollbar.matchesHome && scrollbar.scrollbarWidth === "none", JSON.stringify(scrollbar));

  // 1b. 滚轮仍然能滚(隐藏的是视觉,不是滚动能力)
  await browser.send("Input.dispatchMouseEvent", {
    type: "mouseWheel", x: 700, y: 600, deltaX: 0, deltaY: 400,
  });
  await sleep(500);
  const afterWheel = await browser.eval(`window.scrollY`);
  check("首页:滚轮可滚动", afterWheel > 100, `scrollY=${afterWheel}`);

  // 1c. 两栏都不跟随滚动(去 sticky):左纸签栏与右统计栏应随页面上移
  await browser.eval(`window.scrollTo(0, 0)`);
  await sleep(600);
  const before = await browser.eval(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    return {
      scrollY: window.scrollY,
      sidebar: pick('[data-slot="sidebar"]'),
      aside: pick("main aside"),
      sidebarSticky: (() => { const el = document.querySelector('[data-slot="sidebar"]'); if (!el) return null; let p = el; while (p) { const s = getComputedStyle(p).position; if (s === "sticky") return true; p = p.parentElement; } return false; })(),
      asideSticky: (() => { const el = document.querySelector("main aside"); if (!el) return null; let p = el; while (p) { const s = getComputedStyle(p).position; if (s === "sticky") return true; p = p.parentElement; } return false; })(),
    };
  })()`);
  await browser.eval(`window.scrollTo(0, 600)`);
  await sleep(900);
  const after = await browser.eval(`(() => {
    const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    return { scrollY: window.scrollY, sidebar: pick('[data-slot="sidebar"]'), aside: pick("main aside") };
  })()`);
  // 两栏应随页面一起上移 —— 位移量与页面滚动量一致(不是 sticky:sticky 时位移为 0)
  const scrolled = after.scrollY - before.scrollY;
  const sidebarMoved = before.sidebar && after.sidebar ? before.sidebar.top - after.sidebar.top : 0;
  const asideMoved = before.aside && after.aside ? before.aside.top - after.aside.top : 0;
  check("首页:左侧栏不跟随滚动", scrolled > 100 && Math.abs(sidebarMoved - scrolled) < 40,
    `页面滚了 ${scrolled}px,侧栏上移 ${sidebarMoved}px`);
  check("首页:右侧统计栏不跟随滚动", scrolled > 100 && Math.abs(asideMoved - scrolled) < 40,
    `页面滚了 ${scrolled}px,右栏上移 ${asideMoved}px`);
  check("首页:两栏都不是 sticky", before.sidebarSticky === false && before.asideSticky === false,
    `sidebarSticky=${before.sidebarSticky} asideSticky=${before.asideSticky}`);

  // 1d. boil 涂鸦:1440 可见且在动;<1280 隐藏;reduced-motion 静止
  await browser.eval(`window.scrollTo(0, 0)`);
  await sleep(300);
  const boilWide = await browser.eval(`(() => {
    const els = [...document.querySelectorAll('[data-slot="boil"]')];
    return {
      count: els.length,
      states: els.map((e) => e.getAttribute("data-state")),
      visible: els.map((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return { w: r.width, h: r.height, display: s.display, visibility: s.visibility }; }),
    };
  })()`);
  check("首页:boil 涂鸦共 2 处", boilWide.count === 2, JSON.stringify(boilWide.states));
  check("首页:boil 涂鸦可见", boilWide.visible.every((v) => v.display !== "none" && v.w > 0), JSON.stringify(boilWide.visible));
  check("首页:boil 涂鸦在动", boilWide.states.every((s) => s === "boiling"), JSON.stringify(boilWide.states));
  await browser.screenshot(`${SHOTS}/home-1440-boil.png`);

  // <1280 隐藏
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 1000, deviceScaleFactor: 2, mobile: false });
  await sleep(600);
  const boilNarrow = await browser.eval(`(() => {
    const els = [...document.querySelectorAll('[data-slot="boil"]')];
    return els.map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, display: getComputedStyle(e).display }; });
  })()`);
  check("首页:<1280 隐藏 boil 涂鸦", boilNarrow.every((v) => v.w === 0 || v.h === 0 || v.display === "none"), JSON.stringify(boilNarrow));
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
  await sleep(400);

  // reduced-motion → 静止
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(700);
  const boilReduced = await browser.eval(`[...document.querySelectorAll('[data-slot="boil"]')].map((e) => e.getAttribute("data-state"))`);
  check("首页:reduced-motion 下 boil 静止", boilReduced.every((s) => s === "still"), JSON.stringify(boilReduced));
  await browser.send("Emulation.setEmulatedMedia", { features: [] });
  await sleep(400);

  /* ---------- 2. 详情页 H2/H3 官方悬停 ---------- */
  await browser.goto(`${BASE}/note/${state.noteId}`, { waitMs: 2500 });
  await browser.waitFor(`document.querySelector(".ll-note-prose h2") !== null`);
  const noteScrollbar = await browser.eval(`getComputedStyle(document.documentElement).scrollbarWidth`);
  check("详情页:原生滚动条未被首页规则波及", noteScrollbar !== "none", `scrollbarWidth=${noteScrollbar}`);

  const head = await browser.eval(`(() => {
    const h2 = document.querySelector(".ll-note-prose h2");
    const r = h2.getBoundingClientRect();
    const a = h2.querySelector("a");
    const icon = a ? a.querySelector("svg") : null;
    return {
      hasAnchor: !!a,
      anchorClass: a ? a.getAttribute("class") : null,
      href: a ? a.getAttribute("href") : null,
      iconOpacity: icon ? getComputedStyle(icon).opacity : null,
      iconCount: h2.querySelectorAll("svg[data-slot=icon]").length,
      h2Text: h2.textContent.trim(),
      x: r.x + Math.min(60, r.width / 2),
      y: r.y + r.height / 2,
      h3HasAnchor: !!document.querySelector(".ll-note-prose h3 a"),
      h3IconCount: document.querySelectorAll(".ll-note-prose h3 svg[data-slot=icon]").length,
    };
  })()`);
  check("详情页:H2 有官方锚点 + 链图标", head.hasAnchor && head.iconCount === 1, JSON.stringify({ href: head.href, iconCount: head.iconCount }));
  check("详情页:H3 有官方锚点 + 链图标", head.h3HasAnchor && head.h3IconCount === 1, JSON.stringify({ h3HasAnchor: head.h3HasAnchor, h3IconCount: head.h3IconCount }));
  check("详情页:未悬停时链图标透明", head.iconOpacity === "0", `opacity=${head.iconOpacity}`);
  // 悬停 H2:先把标题滚进视口(笔记可能很长),再量一次位置
  await browser.eval(`document.querySelector(".ll-note-prose h2").scrollIntoView({ block: "center" })`);
  await sleep(700);
  const pos = await browser.eval(`(() => {
    const a = document.querySelector(".ll-note-prose h2 a");
    const r = a.getBoundingClientRect();
    return { x: r.x + Math.min(40, r.width / 2), y: r.y + r.height / 2, hit: document.elementFromPoint(r.x + Math.min(40, r.width / 2), r.y + r.height / 2)?.tagName ?? null };
  })()`);
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pos.x - 30, y: pos.y, button: "none" });
  await sleep(120);
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pos.x, y: pos.y, button: "none" });
  await sleep(700);
  const hovered = await browser.eval(`(() => {
    const h2 = document.querySelector(".ll-note-prose h2");
    const a = h2.querySelector("a");
    const icon = a.querySelector("svg");
    const cs = getComputedStyle(a);
    return {
      iconOpacity: getComputedStyle(icon).opacity,
      decorationLine: cs.textDecorationLine,
      decorationColor: cs.textDecorationColor,
    };
  })()`);
  check("详情页:悬停时链图标淡入", Number(hovered.iconOpacity) > 0.5, `opacity=${hovered.iconOpacity}`);
  check("详情页:悬停时出马克笔色下划线", hovered.decorationLine.includes("underline"), JSON.stringify(hovered));
  await browser.screenshot(`${SHOTS}/note-h2-hover.png`);

  // 键盘聚焦:图标同样可见(group-focus-within)
  await browser.eval(`document.querySelector(".ll-note-prose h2 a").focus()`);
  await sleep(500);
  const focused = await browser.eval(`getComputedStyle(document.querySelector(".ll-note-prose h2 a svg")).opacity`);
  check("详情页:键盘聚焦时链图标可见", Number(focused) > 0.5, `opacity=${focused}`);

  /* ---------- 汇总 ---------- */
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error("验收脚本异常:", e);
  process.exit(1);
});
