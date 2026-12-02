// Phase 19 交付截图 + 量测:卡片纸形制混排、桌面物件、375 无物件、深色桌面。
// 用法: node scripts/shot-phase19.mjs
// 只读取现有笔记,不创建 / 删除任何数据。
import { writeFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3024";
const OUT = "docs/phase19/shots";

const c = await launch({ width: 1440, height: 1900, port: 9371 });
const consoleErrors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") consoleErrors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  consoleErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

// 指定裁剪区域截图(用于桌面物件的细节图)。
async function clipShot(path, clip) {
  const r = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
    clip: { ...clip, scale: 1 },
  });
  writeFileSync(path, Buffer.from(r.data, "base64"));
}

const probe = `(() => {
  const cards = [...document.querySelectorAll("[data-card-variant]")];
  const byVariant = {};
  for (const el of cards) {
    const v = el.getAttribute("data-card-variant");
    byVariant[v] = (byVariant[v] ?? 0) + 1;
  }
  const desk = document.querySelector('[data-slot="desk-objects"]');
  const ds = desk ? getComputedStyle(desk) : null;
  const objects = [...document.querySelectorAll("[data-object]")].map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.getAttribute("data-object"), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  });
  return {
    cards: cards.length,
    byVariant,
    firstFive: cards.slice(0, 5).map((el) => ({
      variant: el.getAttribute("data-card-variant"),
      stock: el.getAttribute("data-stock"),
      edge: el.getAttribute("data-edge"),
    })),
    desk: desk
      ? {
          display: ds.display,
          visibility: ds.visibility,
          zIndex: ds.zIndex,
          position: ds.position,
          ariaHidden: desk.getAttribute("aria-hidden"),
          pointerEvents: ds.pointerEvents,
          svgs: desk.querySelectorAll("svg[data-ink]").length,
        }
      : null,
    objects,
    viewport: { w: innerWidth, h: innerHeight },
    dark: matchMedia("(prefers-color-scheme: dark)").matches,
  };
})()`;

const report = {};
try {
  // 1) 浅色桌面 + 混排卡片流(1900 高视口,索引卡 / 撕边纸条 / 订单本同屏)
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`!!document.querySelector('[data-card-variant]')`, { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1200));
  await c.screenshot(`${OUT}/1-mixed-cards.png`);
  report.light = await c.eval(probe);

  // 2) 桌面物件细节:右侧 380px 竖向切片(上部回形针、下部咖啡渍)
  await clipShot(`${OUT}/2-desk-objects.png`, { x: 1060, y: 0, width: 380, height: 1900 });

  // 3) 375 窄屏:桌面物件必须不出现
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  await c.screenshot(`${OUT}/3-375-no-objects.png`);
  report.narrow = await c.eval(probe);

  // 4) 深色桌面:纸仍浅色,桌面物件保留
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1900, deviceScaleFactor: 2, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-card-variant]')`, { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 1200));
  await c.screenshot(`${OUT}/4-dark.png`);
  report.dark = await c.eval(probe);
  report.dark.ink = await c.eval(`(() => {
    const desk = document.querySelector('[data-slot="desk-objects"]');
    const svg = desk?.querySelector("svg[data-ink]");
    const paper = document.querySelector('[data-card-variant]');
    const s = paper ? getComputedStyle(paper) : null;
    return {
      deskBg: getComputedStyle(document.querySelector("main")).backgroundColor,
      paperBg: s?.backgroundColor ?? null,
      deskSvgNodes: desk?.querySelectorAll("svg[data-ink] path, svg[data-ink] circle, svg[data-ink] ellipse").length ?? 0,
      firstSvgBytes: svg ? svg.outerHTML.length : 0,
    };
  })()`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ base: BASE, report, consoleErrors, hydration }, null, 2));
