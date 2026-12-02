// Phase 22 验收:「写一张」= 独立浮起的纸卡。
// 量测卡片形制 / 与下方卡间距 / hover 抬升与投影加深 / 光标闪烁 / reduced-motion。
// 用法:BASE=http://localhost:3027 node scripts/verify-phase22.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3027";
const OUT = "docs/phase22/shots";
mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1440, height: 1200, port: 9423 });
const errors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const cardInfo = `(() => {
  const link = document.querySelector('a[aria-label="写一张新笔记"]');
  const paper = link.querySelector('[data-slot="paper"]');
  const before = getComputedStyle(paper, '::before');
  const carets = [...paper.querySelectorAll('span[aria-hidden="true"]')].filter(s => s.className.includes('animate-pulse'));
  const caret = carets[0];
  const cs = getComputedStyle(paper);
  const r = paper.getBoundingClientRect();
  const next = link.closest('li')?.nextElementSibling?.querySelector('[data-slot="paper"]');
  const nr = next?.getBoundingClientRect();
  return {
    card: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    gapToNextCard: nr ? Math.round(nr.top - r.bottom) : null,
    classes: paper.className,
    stock: paper.getAttribute('data-stock'),
    shadow: before.boxShadow,
    radius: before.borderRadius,
    translate: cs.translate,
    caret: caret ? {
      exists: true,
      w: getComputedStyle(caret).width,
      h: getComputedStyle(caret).height,
      color: getComputedStyle(caret).backgroundColor,
      animation: getComputedStyle(caret).animationName,
      duration: getComputedStyle(caret).animationDuration,
      iterations: getComputedStyle(caret).animationIterationCount,
      opacity: getComputedStyle(caret).opacity,
    } : { exists: false },
    pencilColor: getComputedStyle(paper.querySelector('svg[data-slot="icon"]')).color,
  };
})()`;

const report = {};
try {
  await c.goto(`${BASE}/`, { waitMs: 2800 });
  await c.waitFor(`!!document.querySelector('a[aria-label="写一张新笔记"]')`, { timeout: 30000 });
  await sleep(1000);

  report.resting = await c.eval(cardInfo);

  // 卡片 + 下方第一张笔记卡的特写
  const clipRect = await c.eval(`(() => {
    const link = document.querySelector('a[aria-label="写一张新笔记"]');
    const paper = link.querySelector('[data-slot="paper"]');
    const r = paper.getBoundingClientRect();
    const next = link.closest('li')?.nextElementSibling?.querySelector('[data-slot="paper"]');
    const nr = next?.getBoundingClientRect();
    return { x: Math.max(0, r.x - 28), y: Math.max(0, r.y - 28), width: r.width + 56, height: (nr ? nr.bottom : r.bottom) - r.top + 96 };
  })()`);
  const shot = async (name, rect = clipRect) => {
    const r = await c.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
      clip: { ...rect, scale: 1 },
    });
    writeFileSync(`${OUT}/${name}`, Buffer.from(r.data, "base64"));
  };

  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(800);
  await shot("1-write-card.png");
  await c.screenshot(`${OUT}/3-home.png`);

  // hover:上浮 2px + 投影加深 + 铅笔变强调色
  const center = await c.rect('a[aria-label="写一张新笔记"]');
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: center.x, y: center.y, button: "none" });
  await sleep(700);
  report.hover = await c.eval(cardInfo);
  await shot("2-write-card-hover.png");

  // reduced-motion:光标动画被压停,仍可见
  await c.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await sleep(400);
  report.reducedMotion = await c.eval(`(() => {
    const paper = document.querySelector('a[aria-label="写一张新笔记"] [data-slot="paper"]');
    const caret = [...paper.querySelectorAll('span[aria-hidden="true"]')].find(s => s.className.includes('animate-pulse'));
    const cs = getComputedStyle(caret);
    return { animation: cs.animationName, duration: cs.animationDuration, iterations: cs.animationIterationCount, opacity: cs.opacity, visibility: cs.visibility };
  })()`);
  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(300);
  const rect2 = await c.eval(`(() => {
    const paper = document.querySelector('a[aria-label="写一张新笔记"] [data-slot="paper"]');
    const r = paper.getBoundingClientRect();
    return { x: Math.max(0, r.x - 28), y: Math.max(0, r.y - 28), width: r.width + 56, height: r.height + 56 };
  })()`);
  await shot("4-write-card-reduced-motion.png", rect2);
} finally {
  await c.close();
}

const checks = {
  "高度 ≈88": report.resting.card.h >= 86 && report.resting.card.h <= 90,
  "与下方卡间距 ≥32(参考图实测≈36)": report.resting.gapToNextCard >= 32,
  "微圆角 >0": parseFloat(report.resting.radius) > 0,
  "双层阴影(before 两个 shadow)": (report.resting.shadow.match(/rgb/g) ?? []).length >= 2,
  "hover 上浮 -2px": report.hover.translate.includes("-2px"),
  "hover 投影加深": report.hover.shadow !== report.resting.shadow,
  "hover 铅笔变强调色": report.hover.pencilColor !== report.resting.pencilColor,
  "光标存在且闪烁": report.resting.caret.exists && report.resting.caret.animation === "pulse",
  "reduced-motion 停闪": report.reducedMotion.duration === "0.01ms" || report.reducedMotion.iterations === "1",
  "无 console error": errors.length === 0,
  "无 hydration 警告": hydration.length === 0,
};

console.log(JSON.stringify({ report, checks, errors: errors.slice(0, 8), hydration }, null, 2));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
