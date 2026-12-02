// Phase 11a 全局 shell:验证 + 截图。
// 用法: node scripts/verify-phase11a.mjs
// CDP 端口 9511 —— p10a/p11b 并行跑无头 Chrome,避开默认端口。
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3010";
const OUT = "docs/phase11a/shots";
const CDP_PORT = 9511;

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `  — ${detail}` : ""}`);
};

const c = await launch({ width: 1440, height: 1000, port: CDP_PORT });
const consoleErrors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") consoleErrors.push(`[${p.type}] ${p.args.map((a) => a.value ?? a.description).join(" ")}`);
});
c.on("Runtime.exceptionThrown", (p) => consoleErrors.push(`[exception] ${p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text}`));
c.on("Log.entryAdded", (p) => {
  if (p.entry.level === "error") consoleErrors.push(`[log.${p.entry.source}] ${p.entry.text}`);
});

try {
  // ---------- 1. 顶栏浅色 ----------
  await c.goto(`${BASE}/`, { waitMs: 5000 });
  // slip 纸本身就是直边(data-edge=cut,与官方 dk-topbar 的米白纸条一致),不会有 data-ink-ready;
  // 手绘感来自顶栏里的 button / keycap / icon 的 ink SVG,等这些就绪。
  await c.waitFor(`document.querySelectorAll("header[data-slot='paper'] svg[data-ink]").length >= 5`, { timeout: 20000 });
  await sleep(800);

  const topbar = await c.eval(`(() => {
    const h = document.querySelector("header[data-slot='paper']");
    if (!h) return null;
    const cs = getComputedStyle(h);
    const wrap = h.parentElement;
    const wcs = getComputedStyle(wrap);
    const logo = h.querySelector("a[aria-label*='首页'] span");
    const nav = [...h.querySelectorAll("nav[aria-label='视图'] a")].map((a) => ({ t: a.textContent, cur: a.getAttribute("aria-current"), bg: getComputedStyle(a).backgroundColor }));
    const kbds = [...h.querySelectorAll("kbd[data-slot='kbd']")].map((k) => ({ t: k.textContent, svg: !!k.querySelector("svg"), font: getComputedStyle(k).fontFamily.slice(0, 30), h: k.getBoundingClientRect().height }));
    return {
      stock: h.getAttribute("data-stock"),
      inkSvgs: [...h.querySelectorAll("svg[data-ink]")].map((s) => s.getAttribute("data-ink")),
      wrapSticky: wcs.position, wrapZ: wcs.zIndex, wrapTop: wcs.top,
      wrapH: wrap.getBoundingClientRect().height,
      h: h.getBoundingClientRect().height,
      logoText: logo?.textContent, logoFont: logo ? getComputedStyle(logo).fontFamily.slice(0, 40) : null, logoShadow: logo ? getComputedStyle(logo).textShadow : null,
      logoSvg: !!h.querySelector("svg[data-slot='logo-mark']"),
      nav, kbds,
      searchLabel: h.querySelector("button[aria-label='搜索笔记'] span")?.textContent,
      searchKbdAriaHidden: h.querySelector("kbd[data-slot='kbd-group']")?.getAttribute("aria-hidden"),
      writeBtn: !!h.querySelector("a[href='/note/new']"),
      // Paper 的纸面在 ::before 伪元素上
      bg: getComputedStyle(h, "::before").backgroundColor,
    };
  })()`);
  console.log(JSON.stringify(topbar, null, 2));

  check("顶栏是 Paper(header) 米白纸 slip", topbar?.stock === "slip" && topbar?.bg === "rgb(251, 248, 241)", `${topbar?.stock} ${topbar?.bg}`);
  check("顶栏内手绘件就绪:2 button + 2 keycap + 2 icon 的 ink SVG", topbar?.inkSvgs.filter((k) => k === "button").length === 2 && topbar.inkSvgs.filter((k) => k === "keycap").length === 2 && topbar.inkSvgs.filter((k) => k === "icon").length >= 2, topbar?.inkSvgs.join());
  check("顶栏 sticky top + z-sticky", topbar?.wrapSticky === "sticky" && topbar?.wrapTop === "0px" && topbar?.wrapZ === "30", `${topbar?.wrapSticky} top=${topbar?.wrapTop} z=${topbar?.wrapZ}`);
  check("顶栏容器 56px(h-14)= 8px 顶留白 + 48px 纸条(官方同)", Math.abs((topbar?.wrapH ?? 0) - 56) < 1 && Math.abs((topbar?.h ?? 0) - 48) < 1, `wrap=${topbar?.wrapH} paper=${topbar?.h}`);
  check("logo 是 LogoMark SVG + 系统字体(非 font-script)", topbar?.logoSvg && !/Kevin/.test(topbar?.logoFont ?? ""), topbar?.logoFont);
  check("logo 文字 ll-riso 套印偏移", /rgb\(/.test(topbar?.logoShadow ?? "") && topbar.logoShadow !== "none", topbar?.logoShadow);
  check("导航 3 项中文:全部/散页/归档", topbar?.nav.map((n) => n.t).join() === "全部,散页,归档", topbar?.nav.map((n) => n.t).join());
  // ll-swipe 底色是 color-mix(... --ll-hi 62% ...),浏览器给 color(srgb ...) 格式 —— 只认 --ll-hi 的 R/G/B(248,220,76)
  const isSwipe = (c) => /248, 220, 76|0\.972549 0\.862745 0\.298039/.test(c);
  check("当前页 aria-current=page + 静态 ll-swipe 黄底;未选中项无底色(只有 hover:ll-swipe)", topbar?.nav.filter((n) => n.cur === "page").length === 1 && topbar?.nav.every((n) => isSwipe(n.bg) === (n.cur === "page")), JSON.stringify(topbar?.nav.map((n) => [n.t, n.cur, n.bg])));
  check("搜索框 placeholder 中文", topbar?.searchLabel === "搜索全部笔记…", topbar?.searchLabel);
  check("kbd 键帽 ×2(Ctrl K),各带 ink SVG", topbar?.kbds.length === 2 && topbar.kbds.every((k) => k.svg), JSON.stringify(topbar?.kbds));
  check("kbd 键帽高度 24px(h-6)", topbar?.kbds.every((k) => Math.abs(k.h - 24) < 1), topbar?.kbds.map((k) => k.h).join());
  check("kbd 组 aria-hidden(装饰提示)", topbar?.searchKbdAriaHidden === "true");
  check("搜索按钮 aria-keyshortcuts", await c.eval(`document.querySelector("button[aria-label='搜索笔记']")?.getAttribute("aria-keyshortcuts")`) === "Control+K Meta+K");
  check("「写一张」手绘小按钮存在", Boolean(topbar?.writeBtn));
  await c.screenshot(`${OUT}/1-topbar-light.png`);
  console.log("shot: topbar light");

  // 导航 hover ll-swipe:鼠标移到「散页」
  const navPt = await c.eval(`(() => { const a = [...document.querySelectorAll("nav[aria-label='视图'] a")].find((x) => x.textContent === "散页"); const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: navPt.x, y: navPt.y, button: "none" });
  await sleep(400);
  const hoverBg = await c.eval(`(() => { const a = [...document.querySelectorAll("nav[aria-label='视图'] a")].find((x) => x.textContent === "散页"); return getComputedStyle(a).backgroundColor; })()`);
  check("导航 hover 马克笔横扫(ll-swipe 黄底)", isSwipe(hoverBg), hoverBg);
  await c.screenshot(`${OUT}/2-topbar-nav-hover.png`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4, button: "none" });

  // 键帽特写:裁切搜索按钮区域
  const kbdRect = await c.eval(`(() => { const b = document.querySelector("button[aria-label='搜索笔记']"); const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await c.send("Page.captureScreenshot", { format: "png", clip: { x: kbdRect.x, y: kbdRect.y, width: kbdRect.w, height: kbdRect.h, scale: 3 } }).then(async (r) => {
    const { writeFileSync, mkdirSync } = await import("node:fs");
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/3-kbd-keycap.png`, Buffer.from(r.data, "base64"));
  });
  console.log("shot: kbd keycap (3x)");

  // ---------- 2. Ctrl K 聚焦搜索 ----------
  await c.eval(`document.activeElement && document.activeElement.blur()`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", modifiers: 2, windowsVirtualKeyCode: 75 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "k", code: "KeyK", modifiers: 2, windowsVirtualKeyCode: 75 });
  await sleep(200);
  const focused = await c.eval(`(() => { const a = document.activeElement; return { tag: a.tagName, type: a.type, sel: a.selectionEnd - a.selectionStart }; })()`);
  check("Ctrl K 聚焦列表搜索框", focused.tag === "INPUT" && focused.type === "search", JSON.stringify(focused));

  // 点顶栏搜索按钮也聚焦
  await c.eval(`document.activeElement && document.activeElement.blur()`);
  await c.click("header button[aria-label='搜索笔记']");
  const focused2 = await c.eval(`document.activeElement.type`);
  check("点击顶栏搜索框 → 聚焦列表搜索框", focused2 === "search", focused2);

  // ---------- 3. 导航切换视图 ----------
  await c.click("nav[aria-label='视图'] a[href='/?view=loose']");
  await sleep(2500);
  const urlAfterNav = await c.eval(`location.search`);
  const curAfterNav = await c.eval(`[...document.querySelectorAll("nav[aria-label='视图'] a")].find((a) => a.getAttribute("aria-current") === "page")?.textContent`);
  check("点「散页」→ URL ?view=loose,aria-current 跟着切", urlAfterNav.includes("view=loose") && curAfterNav === "散页", `${urlAfterNav} cur=${curAfterNav}`);
  await c.goto(`${BASE}/`, { waitMs: 3000 });

  // ---------- 4. 侧栏未被破坏 ----------
  const sidebar = await c.eval(`(() => { const n = document.querySelector("nav[aria-label='分册']"); if (!n) return null; const r = n.getBoundingClientRect(); const hr = document.querySelector("header[data-slot='paper']").getBoundingClientRect(); return { w: r.width, below: r.top >= hr.bottom - 1, tabs: n.querySelectorAll("button").length, clip: n.querySelectorAll("[data-slot='fastener']").length }; })()`);
  check("分册侧栏仍在(176px 宽、在顶栏之下、长尾夹 ≥3 在)", sidebar?.w === 176 && sidebar?.below && sidebar?.tabs >= 4 && sidebar?.clip >= 3, JSON.stringify(sidebar));
  const listHeader = await c.eval(`document.querySelector("main h2")?.textContent`);
  check("列表标题「全部」仍在", /^全部/.test(listHeader ?? ""), listHeader);

  // ---------- 5. 深色顶栏 ----------
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await sleep(600);
  const dark = await c.eval(`(() => { const h = document.querySelector("header[data-slot='paper']"); const desk = getComputedStyle(document.querySelector("main")).backgroundColor; const holes = [...document.querySelectorAll("svg[data-slot='logo-mark'] circle")].map((c) => getComputedStyle(c).fill); return { paper: getComputedStyle(h, "::before").backgroundColor, desk, holes }; })()`);
  check("深色:桌面变深、顶栏纸仍浅色", dark.desk === "rgb(42, 39, 35)" && dark.paper === "rgb(251, 248, 241)", `${dark.desk} / ${dark.paper}`);
  check("深色:LogoMark 圆孔用 --ll-desk 变深色", dark.holes.every((h) => h === "rgb(42, 39, 35)"), dark.holes.join());
  await c.screenshot(`${OUT}/4-topbar-dark.png`);
  console.log("shot: topbar dark");

  // 桌面物件:深色下可见、aria-hidden
  const deskObj = await c.eval(`(() => { const s = document.querySelector("svg[data-slot='desk-objects']"); if (!s) return null; const r = s.getBoundingClientRect(); return { hidden: s.getAttribute("aria-hidden"), display: getComputedStyle(s).display, stroke: getComputedStyle(s.querySelector("path")).stroke, x: r.x, y: r.y, w: r.width }; })()`);
  check("S6 桌面回形针:aria-hidden、可见、token 色", deskObj?.hidden === "true" && deskObj?.display !== "none" && deskObj?.stroke === "rgb(107, 102, 96)", JSON.stringify(deskObj));
  await c.send("Emulation.setEmulatedMedia", { features: [] });
  await sleep(400);

  // ---------- 6. skip-link ----------
  const skipIdle = await c.eval(`(() => { const a = document.querySelector("body > a[href='#main']"); const r = a.getBoundingClientRect(); return { w: r.width, h: r.height, text: a.textContent, cls: a.className.includes("sr-only") }; })()`);
  check("skip-link 平时 sr-only(1px)", skipIdle?.cls && skipIdle.w <= 1 && skipIdle.h <= 1, JSON.stringify(skipIdle));
  check("skip-link 文案中文", skipIdle?.text === "跳到主内容", skipIdle?.text);
  check("skip-link 是 body 第一个可聚焦元素", await c.eval(`(() => { const f = [...document.querySelectorAll("a[href],button,input,select,textarea,[tabindex]:not([tabindex='-1'])")].filter((e) => e.tabIndex >= 0 && !e.closest('[aria-hidden=\\"true\\"]')); return f[0]?.getAttribute("href") === "#main"; })()`));
  // 键盘 Tab 到 skip-link → 显现
  await c.eval(`document.activeElement && document.activeElement.blur(); document.body.focus()`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await sleep(300);
  const skipFocus = await c.eval(`(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); const cs = getComputedStyle(a); return { href: a.getAttribute("href"), w: r.width, h: r.height, pos: cs.position, z: cs.zIndex, bg: cs.backgroundColor, top: cs.top }; })()`);
  check("Tab 后 skip-link 获得焦点并显现(固定定位、非 1px)", skipFocus.href === "#main" && skipFocus.pos === "fixed" && skipFocus.w > 80 && skipFocus.h > 30 && skipFocus.z === "1200", JSON.stringify(skipFocus));
  check("skip-link focus 态马克笔横扫(ll-swipe 黄底)", isSwipe(skipFocus.bg), skipFocus.bg);
  await c.screenshot(`${OUT}/5-skip-link-focus.png`);
  console.log("shot: skip-link focus");
  // Enter → 主内容获焦
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(300);
  const afterSkip = await c.eval(`(() => ({ tag: document.activeElement.tagName, id: document.activeElement.id, outline: getComputedStyle(document.activeElement).outlineStyle }))()`);
  check("Enter 跳到 #main 且 <main> 获焦(tabIndex=-1、无 outline)", afterSkip.tag === "MAIN" && afterSkip.id === "main" && afterSkip.outline === "none", JSON.stringify(afterSkip));

  // ---------- 7. reduced-motion ----------
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(500);
  const rm = await c.eval(`(() => { const root = getComputedStyle(document.documentElement); const logo = document.querySelector("a[aria-label*='首页'] svg[data-slot='logo-mark']"); const lcs = logo ? getComputedStyle(logo) : null; return { scroll: root.scrollBehavior, pad: root.scrollPaddingTop, motion: root.getPropertyValue("--ll-motion").trim(), logoDur: lcs?.transitionDuration }; })()`);
  check("reduced-motion:scroll-behavior auto", rm.scroll === "auto", rm.scroll);
  check("reduced-motion:--ll-motion 0(过渡归零)", rm.motion === "0", rm.motion);
  check("scroll-padding-top 5rem(两态都有)", rm.pad === "80px", rm.pad);
  await c.screenshot(`${OUT}/6-reduced-motion.png`);
  console.log("shot: reduced motion");
  await c.send("Emulation.setEmulatedMedia", { features: [] });
  await sleep(300);
  const nm = await c.eval(`getComputedStyle(document.documentElement).scrollBehavior`);
  check("默认(无 reduce):scroll-behavior smooth", nm === "smooth", nm);

  // ---------- 8. 375 窄屏 ----------
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "hover", value: "none" }, { name: "pointer", value: "coarse" }] });
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  const narrow = await c.eval(`(() => { const h = document.querySelector("header[data-slot='paper']").getBoundingClientRect(); const nav = document.querySelector("nav[aria-label='视图']"); const kbdG = document.querySelector("kbd[data-slot='kbd-group']"); const logoSvg = document.querySelector("svg[data-slot='logo-mark']"); return { overflowX: document.documentElement.scrollWidth > window.innerWidth, w: h.width, navDisplay: getComputedStyle(nav).display, kbdDisplay: kbdG ? getComputedStyle(kbdG).display : "none", logoSvgDisplay: getComputedStyle(logoSvg).display, logoText: !!document.querySelector("a[aria-label*='首页'] span") }; })()`);
  check("375:无横向溢出", !narrow.overflowX, JSON.stringify(narrow));
  check("375:导航 / 键帽隐藏(sm 以下);logo 图标保留(官方 max-[359px],375 > 359 不触发)", narrow.navDisplay === "none" && narrow.kbdDisplay === "none" && narrow.logoSvgDisplay === "block" && narrow.logoText);
  await c.screenshot(`${OUT}/7-topbar-375.png`);
  console.log("shot: 375");
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [] });

  // ---------- 9. print 预览 ----------
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  // print 媒体:用 CDP 的 media 参数(不是 features)
  await c.send("Emulation.setEmulatedMedia", { media: "print" });
  await sleep(800);
  const pr = await c.eval(`(() => {
    const vis = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : "absent"; };
    const main = getComputedStyle(document.querySelector("main"));
    const paper = document.querySelector("article[data-slot='paper']");
    const pcs = paper ? getComputedStyle(paper) : null;
    const pb = paper ? getComputedStyle(paper, "::before") : null;
    return {
      header: vis("header[data-slot='paper']"), sidebar: vis("nav[aria-label='分册']"), desk: vis("svg[data-slot='desk-objects']"),
      fastener: vis("[data-slot='fastener']"),
      deskBg: main.backgroundColor, deskImg: main.backgroundImage.slice(0, 30),
      paperBg: pb?.backgroundColor, paperImg: pb?.backgroundImage.slice(0, 30), paperShadow: pb?.boxShadow,
      paperRotate: pcs?.rotate, articleBreak: pcs?.breakInside,
      color: getComputedStyle(document.body).color, mainPad: main.padding,
    };
  })()`);
  check("print:顶栏 / 侧栏 / 桌面物件 / 长尾夹隐藏", pr.header === "none" && pr.sidebar === "none" && pr.desk === "none" && pr.fastener === "none", `${pr.header}/${pr.sidebar}/${pr.desk}/${pr.fastener}`);
  check("print:桌面纯白、去纹理", pr.deskBg === "rgb(255, 255, 255)" && (pr.deskImg === "none" || pr.deskImg === "none,"), `${pr.deskBg} ${pr.deskImg}`);
  check("print:卡片纸面纯白、去纹理、去投影", pr.paperBg === "rgb(255, 255, 255)" && (pr.paperImg === "none" || pr.paperImg === "none,") && pr.paperShadow === "none", `${pr.paperBg} ${pr.paperImg} ${pr.paperShadow}`);
  check("print:卡片不旋转、分页不被切断", pr.paperRotate === "none" && pr.articleBreak === "avoid", `${pr.paperRotate} ${pr.articleBreak}`);
  check("print:文字纯黑", pr.color === "rgb(0, 0, 0)", pr.color);
  // 列表页功能件:新建入口 / 搜索 / 标签折叠 / 列表标题 都不印;布局撑满
  const prFn = await c.eval(`(() => {
    const vis = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : "absent"; };
    const wrap = document.querySelector("main div");
    return { newCard: vis("a[aria-label='写一张新笔记']"), search: vis("input[type='search']"), details: vis("details"), listH2: vis("main section > h2"), wrapW: wrap?.getBoundingClientRect().width, mainW: document.querySelector("main").getBoundingClientRect().width };
  })()`);
  check("print:列表功能件(新建/搜索/标签折叠/列表标题)不印", prFn.newCard === "none" && prFn.search === "none" && prFn.details === "none" && prFn.listH2 === "none", JSON.stringify(prFn));
  check("print:列表撑满 main 宽度", Math.abs(prFn.wrapW - prFn.mainW) < 16, `wrap=${prFn.wrapW} main=${prFn.mainW}`);
  await c.screenshot(`${OUT}/8-print-preview.png`);
  console.log("shot: print preview");
  await c.send("Emulation.setEmulatedMedia", { media: "" });

  // ---------- 10. 详情页:顶栏不出现(layout 不含顶栏)、skip-link 与桌面物件在 ----------
  const href = await c.eval(`document.querySelector("article a[href^='/note/']")?.getAttribute("href")`);
  if (href) {
    await c.goto(`${BASE}${href}`, { waitMs: 3500 });
    const note = await c.eval(`(() => ({ header: !!document.querySelector("header[data-slot='paper'] nav[aria-label='视图']"), skip: !!document.querySelector("body > a[href='#main']"), mainId: document.querySelector("main")?.id, desk: !!document.querySelector("svg[data-slot='desk-objects']") }))()`);
    check("详情页:无顶栏(首页专属)、skip-link 与桌面物件在", !note.header && note.skip && note.desk, JSON.stringify(note));
    if (!note.mainId) console.log("  ℹ 详情页 <main> 无 id=main(skip-link 在详情页退化为 #main 锚点,note/[uid]/page.tsx 不在本域)");
    // 详情页 print:标题 header 不能被藏(顶栏选择器要精确到 main > div > header)、操作按钮藏
    await c.send("Emulation.setEmulatedMedia", { media: "print" });
    await sleep(500);
    const npr = await c.eval(`(() => { const vis = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : "absent"; }; const h1 = document.querySelector("main h1"); return { h1: vis("main h1"), h1Bg: h1 ? getComputedStyle(h1).backgroundColor : null, h1Shadow: h1 ? getComputedStyle(h1).textShadow : null, back: vis("main > div > a[href='/']"), actions: vis("main article button[data-slot='button']"), hint: vis("main p.border-dashed"), pager: vis("main nav[aria-label='相邻笔记']") }; })()`);
    check("详情页 print:H1 标题在(未被 header 规则误藏),无垫底无阴影", npr.h1 !== "none" && (npr.h1Bg === "rgba(0, 0, 0, 0)" || npr.h1Bg === "transparent") && npr.h1Shadow === "none", JSON.stringify(npr));
    check("详情页 print:返回 / 操作按钮 / 提示行 / 翻页 不印", npr.back === "none" && npr.actions === "none" && npr.hint === "none" && (npr.pager === "none" || npr.pager === "absent"), JSON.stringify(npr));
    await c.screenshot(`${OUT}/9-print-note.png`);
    console.log("shot: print preview (note)");
    await c.send("Emulation.setEmulatedMedia", { media: "" });
  }

  // ---------- 控制台 ----------
  const real = consoleErrors.filter((e) => !/favicon|Next\.js.*dev|Download the React DevTools|\[HMR\]/.test(e));
  check("控制台 0 error / 0 warning(含 hydration)", real.length === 0, real.slice(0, 5).join(" | "));
} finally {
  await c.close();
}
console.log(`\n${pass}/${pass + fail} passed${fail ? `, ${fail} FAILED` : ""}`);
process.exit(fail ? 1 : 0);
