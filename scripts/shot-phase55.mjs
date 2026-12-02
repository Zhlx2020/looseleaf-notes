// Phase 55 验收:首页静态手绘涂鸦(撤掉 Boil 沸腾动画)。
// 用法: node scripts/shot-phase55.mjs [base]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SHOTS = "docs/phase55/shots";

let nextPort = 9360;
async function withPage(opts, fn) {
  const c = await launch({ ...opts, port: nextPort++ });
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

/** 按左右分区截涂鸦特写:左簇(x < 30% 视口)、右簇(x > 70% 视口)。 */
async function clipShot(c, side, path, pad = 30) {
  const r = await c.eval(`(() => {
    const side = ${JSON.stringify(side)};
    const frac = side === "left" ? 0.3 : 0.7;
    const els = [...document.querySelectorAll('[data-slot="desk-doodle"]')].filter((el) => {
      const x = el.getBoundingClientRect().left;
      return side === "left" ? x < window.innerWidth * frac : x > window.innerWidth * frac;
    });
    if (!els.length) return null;
    const rs = els.map((e) => e.getBoundingClientRect());
    const x = Math.min(...rs.map((r) => r.left));
    const y = Math.min(...rs.map((r) => r.top));
    const x2 = Math.max(...rs.map((r) => r.right));
    const y2 = Math.max(...rs.map((r) => r.bottom));
    return { x, y, w: x2 - x, h: y2 - y };
  })()`);
  if (!r) return null;
  const shot = await c.send("Page.captureScreenshot", {
    format: "png",
    clip: {
      x: Math.max(0, r.x - pad),
      y: Math.max(0, r.y - pad),
      width: r.w + pad * 2,
      height: r.h + pad * 2,
      scale: 2,
    },
    captureBeyondViewport: false,
  });
  const { writeFileSync, mkdirSync } = await import("node:fs");
  const { dirname } = await import("node:path");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(shot.data, "base64"));
  return path;
}

const report = {};

/* ---------- 1) 桌面 1440×900 ---------- */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1500);
  await hideDevIndicator(c);

  report.desktop = await c.eval(`(() => {
    const de = document.documentElement;
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
    const doodles = [...document.querySelectorAll('[data-slot="desk-doodle"]')].map((el) => ({
      name: el.getAttribute('data-doodle-name'),
      rect: rect(el),
      ariaHidden: el.getAttribute('aria-hidden'),
      pointerEvents: getComputedStyle(el).pointerEvents,
    }));
    // boil 动画应当彻底消失
    const boil = [...document.querySelectorAll('[data-slot="boil"]')].map((el) => ({
      state: el.getAttribute('data-state'),
      frame: el.getAttribute('data-frame'),
    }));
    // 中栏可滚区(正文)与卡片
    const list = document.querySelector('.ll-col-scroll');
    const cards = [...document.querySelectorAll('article[data-card-variant]')].map((a) => rect(a));
    const stats = document.querySelector('aside [data-slot="paper"], aside > div, aside');
    const overlap = (a, b) => a && b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      document: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight, scrollTop: de.scrollTop },
      main: { overflow: getComputedStyle(document.querySelector('main')).overflow, height: Math.round(document.querySelector('main').getBoundingClientRect().height) },
      list: list ? { rect: rect(list), scrollHeight: list.scrollHeight, clientHeight: list.clientHeight, scrollTop: list.scrollTop } : null,
      boilCount: boil.length,
      boil,
      doodleCount: doodles.length,
      doodles,
      // 涂鸦压到正文卡片了吗
      overlapsCard: doodles.filter((d) => cards.some((c) => overlap(d.rect, c))).map((d) => d.name),
      overlapsList: doodles.filter((d) => overlap(d.rect, rect(list))).map((d) => d.name),
      statsRect: rect(document.querySelector('aside')),
      deskObjects: [...document.querySelectorAll('[data-slot="desk-objects"] [data-object]')].map((el) => ({ obj: el.getAttribute('data-object'), rect: rect(el) })),
    };
  })()`);

  await c.screenshot(`${SHOTS}/desktop-1440-home.png`);

  // 涂鸦特写:左簇(纸签栏下方)与右簇(统计卡下方)
  await clipShot(c, "left", `${SHOTS}/desktop-1440-doodle-left.png`);
  await clipShot(c, "right", `${SHOTS}/desktop-1440-doodle-right.png`);

  // reduced-motion:静态涂鸦本来就没有动画 —— 连续两帧比对 SVG 内容是否完全一致
  report.desktop.stillFrames = await c.eval(`(() => {
    const el = document.querySelector('[data-slot="desk-doodle"] svg');
    if (!el) return null;
    const a = el.innerHTML;
    return new Promise((res) => setTimeout(() => res({ identical: a === el.innerHTML, hasBoil: !!el.closest('[data-slot="boil"]') }), 1200));
  })()`);

  report.desktop.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* ---------- 2) 移动端 375×812 ---------- */
await withPage({ width: 375, height: 812 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1200);
  await hideDevIndicator(c);

  report.mobile = await c.eval(`(() => {
    const de = document.documentElement;
    const visible = [...document.querySelectorAll('[data-slot="desk-doodle"]')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
    }).length;
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      document: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight },
      doodleInDom: document.querySelectorAll('[data-slot="desk-doodle"]').length,
      doodleVisible: visible,
      boilCount: document.querySelectorAll('[data-slot="boil"]').length,
    };
  })()`);

  // 整页(窄屏是整页滚)
  const full = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
  });
  const { writeFileSync, mkdirSync } = await import("node:fs");
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(`${SHOTS}/mobile-375-home-full.png`, Buffer.from(full.data, "base64"));

  await c.screenshot(`${SHOTS}/mobile-375-home.png`);
  report.mobile.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* ---------- 3) 窄一点的桌面 1280×720(垂直空间最紧,查涂鸦是否被裁 / 是否压内容) ---------- */
await withPage({ width: 1280, height: 720 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1200);
  await hideDevIndicator(c);

  report.desktop1280 = await c.eval(`(() => {
    const de = document.documentElement;
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom), right: Math.round(r.right) }; };
    const doodles = [...document.querySelectorAll('[data-slot="desk-doodle"]')].map((el) => ({ name: el.getAttribute('data-doodle-name'), rect: rect(el) }));
    const list = document.querySelector('.ll-col-scroll');
    const nav = document.querySelector('[data-slot="sidebar"]');
    const overlap = (a, b) => a && b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
    const cards = [...document.querySelectorAll('article[data-card-variant]')].map((a) => rect(a));
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      document: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight },
      doodles,
      // 涂鸦被视口底裁掉了吗
      clipped: doodles.filter((d) => d.rect.bottom > window.innerHeight).map((d) => d.name),
      overlapsCard: doodles.filter((d) => cards.some((c) => overlap(d.rect, c))).map((d) => d.name),
      overlapsList: doodles.filter((d) => overlap(d.rect, rect(list))).map((d) => d.name),
      nav: rect(nav),
      list: list ? { rect: rect(list), scrollHeight: list.scrollHeight, clientHeight: list.clientHeight } : null,
    };
  })()`);
  await c.screenshot(`${SHOTS}/desktop-1280-home.png`);
  report.desktop1280.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* ---------- 4) reduced-motion:静态涂鸦在 reduce 下与常规完全一致 ---------- */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1200);
  report.reducedMotion = await c.eval(`(() => {
    const els = [...document.querySelectorAll('[data-slot="desk-doodle"] svg')];
    const before = els.map((e) => e.innerHTML);
    return new Promise((res) => setTimeout(() => {
      const after = [...document.querySelectorAll('[data-slot="desk-doodle"] svg')].map((e) => e.innerHTML);
      res({
        reducedMotionMatches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        doodleSvgs: els.length,
        identical: before.length === after.length && before.every((h, i) => h === after[i]),
        boilCount: document.querySelectorAll('[data-slot="boil"]').length,
        hasAnimation: [...document.querySelectorAll('[data-slot="desk-doodle"] *')].some((el) => getComputedStyle(el).animationName !== 'none'),
      });
    }, 1500));
  })()`);
  report.reducedMotion.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

console.log(JSON.stringify(report, null, 2));
