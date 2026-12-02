// Phase 54 验收:桌面「整页固定 + 中列单独滚」,移动端仍整页滚。
// 用法: node scripts/verify-phase54-scroll.mjs [base]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SHOTS = "docs/phase54/shots";

// hideScrollbars:false —— 必须让 Chrome 画出原生滚动条,才能证明「不可见」是 CSS 干的
// (默认 true 会用浏览器开关把滚动条藏掉,验证就失去意义了)。
let nextPort = 9340;
async function withPage(opts, fn) {
  const c = await launch({ ...opts, port: nextPort++, hideScrollbars: false });
  const messages = [];
  c.on("Runtime.consoleAPICalled", (p) => {
    if (["error", "warning"].includes(p.type)) {
      messages.push(p.args.map((a) => a.value ?? a.description).join(" "));
    }
  });
  c.on("Runtime.exceptionThrown", (p) =>
    messages.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
  );
  try {
    await fn(c, messages);
  } finally {
    await c.close();
  }
}

async function hideDevIndicator(c) {
  await c.eval(`(() => {
    const style = document.createElement('style');
    style.textContent = 'nextjs-portal { display: none !important; }';
    document.head.appendChild(style);
    return true;
  })()`);
}

/** 在指定坐标上滚滚轮。 */
async function wheel(c, x, y, deltaY) {
  await c.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x,
    y,
    deltaX: 0,
    deltaY,
    pointerType: "mouse",
  });
  await sleep(500);
}

/** 按一个键。 */
async function press(c, { key, code, vk }) {
  await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(600);
}

const report = {};

/* ---------- 1) 桌面 1440×900 ---------- */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1200);

  report.desktop = await c.eval(`(() => {
    const list = document.querySelector('.ll-col-scroll');
    const main = document.querySelector('main');
    const topbar = document.querySelector('main header');
    const aside = document.querySelector('main aside');
    const nav = document.querySelector('[data-slot="sidebar"]');
    const de = document.documentElement;
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const cs = list ? getComputedStyle(list) : null;
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      mainOverflow: getComputedStyle(main).overflow,
      mainHeight: Math.round(main.getBoundingClientRect().height),
      document: {
        scrollHeight: de.scrollHeight,
        clientHeight: de.clientHeight,
        scrollbarGutter: de.offsetWidth - de.clientWidth,
        scrollbarWidth: getComputedStyle(de).scrollbarWidth,
      },
      list: {
        exists: !!list,
        rect: rect(list),
        scrollHeight: list?.scrollHeight ?? null,
        clientHeight: list?.clientHeight ?? null,
        scrollWidth: list?.scrollWidth ?? null,
        clientWidth: list?.clientWidth ?? null,
        scrollbarGutter: list ? list.offsetWidth - list.clientWidth : null,
        scrollbarWidth: cs?.scrollbarWidth ?? null,
        overflowY: cs?.overflowY ?? null,
        overflowX: cs?.overflowX ?? null,
        scrollTop: list?.scrollTop ?? null,
        tabIndex: list?.tabIndex ?? null,
        role: list?.getAttribute('role') ?? null,
      },
      anchors: { topbar: rect(topbar), aside: rect(aside), nav: rect(nav) },
      fastenerOverflow: [...document.querySelectorAll('[data-slot="fastener"]')].map((el) => {
        const r = el.getBoundingClientRect();
        const box = list?.getBoundingClientRect();
        return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), outsideLeft: box ? Math.round(box.left - r.left) : null };
      }),
    };
  })()`);

  // 滚轮:指针悬在中列卡片上
  const mid = await c.eval(`(() => {
    const list = document.querySelector('.ll-col-scroll');
    const r = list.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 120) };
  })()`);
  await wheel(c, mid.x, mid.y, 600);
  report.desktop.afterWheel = await c.eval(`(() => {
    const list = document.querySelector('.ll-col-scroll');
    const de = document.documentElement;
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), h: Math.round(r.height) }; };
    return {
      listScrollTop: Math.round(list.scrollTop),
      windowScrollY: Math.round(window.scrollY),
      docScrollTop: Math.round(de.scrollTop),
      topbar: rect('main header'),
      aside: rect('main aside'),
      nav: rect('[data-slot="sidebar"]'),
    };
  })()`);
  // 滚轮:指针悬在左栏(侧栏不滚、也不该把页面带动)
  const left = await c.eval(`(() => {
    const nav = document.querySelector('[data-slot="sidebar"]');
    const r = nav.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + 40) };
  })()`);
  await wheel(c, left.x, left.y, 600);
  report.desktop.afterWheelOnSidebar = await c.eval(`(() => ({
    listScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollTop),
    windowScrollY: Math.round(window.scrollY),
  }))()`);

  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/desktop-1440-scrolled.png`);

  // 键盘翻页:先归零,再按 Home → PageDown → End,逐步确认中列被驱动
  await c.eval(`(() => { document.querySelector('.ll-col-scroll').focus(); document.querySelector('.ll-col-scroll').scrollTop = 0; return true; })()`);
  await press(c, { key: "PageDown", code: "PageDown", vk: 34 });
  report.desktop.afterPageDown = await c.eval(`(() => ({
    listScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollTop),
    windowScrollY: Math.round(window.scrollY),
    active: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName,
  }))()`);

  await press(c, { key: "End", code: "End", vk: 35 });
  report.desktop.afterEnd = await c.eval(`(() => ({
    listScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollTop),
    maxScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollHeight - document.querySelector('.ll-col-scroll').clientHeight),
  }))()`);

  await press(c, { key: "Home", code: "Home", vk: 36 });
  report.desktop.afterHome = await c.eval(`(() => ({
    listScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollTop),
  }))()`);

  // 卡片位置 / 宽度不应因容器加 padding 而移动
  report.desktop.cards = await c.eval(`(() => {
    const list = document.querySelector('.ll-col-scroll');
    const lb = list.getBoundingClientRect();
    const cs = getComputedStyle(list);
    const cards = [...document.querySelectorAll('article[data-card-variant]')].slice(0, 5).map((a) => {
      const r = a.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) };
    });
    // 手绘纸边外溢 ~5px、撕纸卡回形针 -left-3 ~12px:都在 padding box 内 → 不被裁切
    const inks = [...document.querySelectorAll('article[data-card-variant] svg[data-ink="sheet"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right) };
    });
    return {
      paddingBox: { left: Math.round(lb.left), right: Math.round(lb.right) },
      contentBox: { left: Math.round(lb.left + parseFloat(cs.paddingLeft)), right: Math.round(lb.right - parseFloat(cs.paddingRight)) },
      cards,
      minInkLeft: inks.length ? Math.min(...inks.map((i) => i.left)) : null,
      maxInkRight: inks.length ? Math.max(...inks.map((i) => i.right)) : null,
    };
  })()`);

  // 回到顶部截一张「未滚动」图
  await c.eval(`(() => { document.querySelector('.ll-col-scroll').scrollTop = 0; return true; })()`);
  await sleep(400);
  await c.screenshot(`${SHOTS}/desktop-1440-top.png`);

  report.desktop.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* ---------- 2) 移动端 375×812 ---------- */
await withPage({ width: 375, height: 812 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1200);

  report.mobile = await c.eval(`(() => {
    const list = document.querySelector('.ll-col-scroll');
    const de = document.documentElement;
    const cs = list ? getComputedStyle(list) : null;
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      document: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight },
      list: {
        exists: !!list,
        overflowY: cs?.overflowY ?? null,
        scrollHeight: list?.scrollHeight ?? null,
        clientHeight: list?.clientHeight ?? null,
        scrollbarGutter: list ? list.offsetWidth - list.clientWidth : null,
      },
      mainOverflow: getComputedStyle(document.querySelector('main')).overflow,
    };
  })()`);

  await wheel(c, 187, 400, 600);
  report.mobile.afterWheel = await c.eval(`(() => ({
    windowScrollY: Math.round(window.scrollY),
    listScrollTop: Math.round(document.querySelector('.ll-col-scroll').scrollTop),
  }))()`);

  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/mobile-375-scrolled.png`);
  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(400);
  await c.screenshot(`${SHOTS}/mobile-375-top.png`);

  report.mobile.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

console.log(JSON.stringify(report, null, 2));
