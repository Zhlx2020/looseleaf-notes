// Phase 48 交付截图 + 断言:首页无持续闪烁动画、侧栏无溢出滚动条。
// 用法:BASE=http://localhost:3053 node scripts/shot-phase48.mjs
import { mkdirSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3053";
const OUT = "docs/phase48/shots";
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

// 枚举页面上所有「无限循环」的 CSS 动画(含伪元素)。交互态动画(hover 等)在
// 静止页面上不会处于 running,这里只看当前真的在跑、且 iterations=Infinity 的。
const INFINITE_ANIMS = `(() => {
  const out = [];
  for (const a of document.getAnimations()) {
    const t = a.effect?.target;
    if (!t) continue;
    const timing = a.effect.getComputedTiming();
    if (timing.iterations !== Infinity) continue;
    if (a.playState !== "running") continue;
    const el = t.nodeType === 1 ? t : t.parentElement;
    out.push({
      name: a.animationName ?? a.constructor.name,
      tag: el?.tagName?.toLowerCase() ?? "?",
      slot: el?.getAttribute?.("data-slot") ?? null,
      cls: (el?.className ?? "").toString().slice(0, 120),
      pseudo: a.effect.pseudoElement ?? null,
      text: (el?.textContent ?? "").trim().slice(0, 40),
    });
  }
  return out;
})()`;

const SIDEBAR_METRICS = `(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      clientW: el.clientWidth,
      scrollW: el.scrollWidth,
      clientH: el.clientHeight,
      scrollH: el.scrollHeight,
      offsetW: el.offsetWidth,
      barX: el.offsetWidth - el.clientWidth,
      barY: el.offsetHeight - el.clientHeight,
      overflowX: cs.overflowX,
      overflowY: cs.overflowY,
      scrollbarWidth: cs.scrollbarWidth,
    };
  };
  // 找出真正把滚动区撑破的子孙(墨迹 svg 的 pad 会超出宿主 10px)
  const content = document.querySelector('[data-slot="sidebar-content"]');
  const offenders = [];
  if (content) {
    const cr = content.getBoundingClientRect();
    const right = cr.left + content.clientLeft + content.clientWidth;
    const bottom = cr.top + content.clientTop + content.clientHeight;
    for (const el of content.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      const dx = Math.round((r.right - right) * 10) / 10;
      const dy = Math.round((r.bottom - bottom) * 10) / 10;
      if (dx > 0.5 || dy > 0.5) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          slot: el.getAttribute("data-slot"),
          ink: el.getAttribute("data-ink"),
          dx,
          dy,
          cls: (el.className?.baseVal ?? el.className ?? "").toString().slice(0, 80),
        });
      }
    }
  }
  return {
    sidebar: pick('[data-slot="sidebar"]'),
    content: pick('[data-slot="sidebar-content"]'),
    menu: pick('[data-slot="sidebar-menu"]'),
    offenders,
    viewport: { w: innerWidth, h: innerHeight },
  };
})()`;

const NEW_CARD = `(() => {
  const card = document.querySelector('a[aria-label="写一张新笔记"]');
  if (!card) return null;
  const tw = card.querySelector('[data-slot="typewriter"]');
  return {
    text: card.textContent.trim(),
    hasTypewriter: !!tw,
    typewriterState: tw?.getAttribute("data-state") ?? null,
    carets: card.querySelectorAll('[data-slot="typewriter-caret"]').length,
    pulsing: card.querySelectorAll(".animate-pulse").length,
    cardRect: (() => { const r = card.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })(),
  };
})()`;

// hideScrollbars:false —— 要肉眼/测量都确认侧栏没有滚动条(默认 true 会掩盖问题)
const c = await launch({ width: 1440, height: 1000, port: 9478, hideScrollbars: false });
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const report = {};

async function hideDevOverlay() {
  await c.eval(`(() => {
    let s = document.getElementById("p48-hide-dev");
    if (!s) {
      s = document.createElement("style");
      s.id = "p48-hide-dev";
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    }
  })()`);
}

async function shot(path) {
  await hideDevOverlay();
  await c.screenshot(path);
}

async function inspect(width, height, label) {
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  // 等打字结束(光标不再闪),再观察 3 秒内的动画清单
  await sleep(2500);
  const anims1 = await c.eval(INFINITE_ANIMS);
  await sleep(1500);
  const anims2 = await c.eval(INFINITE_ANIMS);
  const card = await c.eval(NEW_CARD);
  const sidebar = await c.eval(SIDEBAR_METRICS);
  await shot(`${OUT}/${label}-home.png`);

  // 侧栏局部大图
  const clip = await c.eval(`(() => {
    const el = document.querySelector('[data-slot="sidebar"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 12), width: Math.min(r.width + 24, innerWidth - 24), height: Math.min(r.height + 24, innerHeight - 24) };
  })()`);
  if (clip) {
    await hideDevOverlay();
    const img = await c.send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 2 } });
    const { writeFileSync } = await import("node:fs");
    writeFileSync(`${OUT}/${label}-sidebar.png`, Buffer.from(img.data, "base64"));
  }

  report[label] = { anims1, anims2, card, sidebar };
  return report[label];
}

try {
  const wide = await inspect(1440, 1000, "1440");
  const mid = await inspect(1280, 900, "1280");

  // 375 窄屏:卡片上的静态竖线替代了原来的 animate-pulse,同样不应有任何无限动画
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 2, mobile: true });
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await sleep(2500);
  const narrowAnims = await c.eval(INFINITE_ANIMS);
  report.narrow375 = { anims: narrowAnims };
  await shot(`${OUT}/375-home.png`);
  check("375 无无限循环动画", narrowAnims.length === 0, JSON.stringify(narrowAnims));

  for (const [label, r] of Object.entries({ "1440": wide, "1280": mid })) {
    check(`${label} 无无限循环动画`, r.anims1.length === 0 && r.anims2.length === 0, JSON.stringify(r.anims1.concat(r.anims2)));
    check(`${label} 「写一张」卡无闪烁光标`, r.card && r.card.carets === 0 && r.card.pulsing === 0 && r.card.typewriterState === "idle", JSON.stringify(r.card));
    check(`${label} 侧栏无横向溢出`, r.sidebar.content && r.sidebar.content.scrollW <= r.sidebar.content.clientW, JSON.stringify(r.sidebar.content));
    check(`${label} 侧栏横向已裁剪`, r.sidebar.content && r.sidebar.content.overflowX === "hidden", JSON.stringify(r.sidebar.content));
    check(`${label} 滚动条视觉已隐藏`, r.sidebar.content && r.sidebar.content.scrollbarWidth === "none", JSON.stringify(r.sidebar.content));
    check(`${label} 侧栏无可见滚动条(offsetW==clientW / offsetH==clientH)`, r.sidebar.content && r.sidebar.content.barX === 0 && r.sidebar.content.barY === 0, JSON.stringify(r.sidebar.content));
    check(`${label} 侧栏宽度 192px`, r.sidebar.sidebar && r.sidebar.sidebar.offsetW === 192, JSON.stringify(r.sidebar.sidebar));
  }
} finally {
  await c.close();
}

report.errors = errors.slice(0, 6);
console.log(JSON.stringify(report, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
