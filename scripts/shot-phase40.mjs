// Phase 40 对比截图:
//   VARIANT=v2 node scripts/shot-phase40.mjs   (官方 sidebar)
//   VARIANT=v1 node scripts/shot-phase40.mjs   (当前纸签栏,page.tsx 临时切回 v1 后运行)
// 同视口 1440×1000 / 同数据(默认「全部」视图)/ 同页。
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3045";
const VARIANT = process.env.VARIANT ?? "v2";
const OUT = `docs/phase40/shots`;
mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1440, height: 1000, port: 9450 });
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

const SIDEBAR =
  VARIANT === "v2"
    ? `[...document.querySelectorAll('[data-slot="sidebar"]')].find((el) => el.offsetParent !== null)`
    : `document.querySelector('nav[aria-label="分册"]')`;

const sidebarRectExpr = `(() => { const el = ${SIDEBAR}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`;

async function shot(path, clip) {
  const r = await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(path, Buffer.from(r.data, "base64"));
  return path;
}

async function capture(label, prefix) {
  await c.goto(`${BASE}/`, { waitMs: 3200 });
  await c.waitFor(`!!(${SIDEBAR})`, { timeout: 25000 });
  await c.waitFor(`!!document.querySelector('[data-card-variant]')`, { timeout: 25000 });
  await sleep(1600);

  // ① 全页(默认「全部」)
  await shot(`${OUT}/${prefix}-full.png`);

  // 侧栏特写(全部选中)
  let rect = await c.eval(sidebarRectExpr);
  if (rect) {
    await shot(`${OUT}/${prefix}-sidebar-all.png`, {
      x: Math.max(0, rect.x - 16),
      y: Math.max(0, rect.y - 16),
      width: rect.width + 32,
      height: Math.min(rect.height + 32, 1000 - Math.max(0, rect.y - 16)),
    });
  }

  // ③ 选中态特写:点开第一个分册
  const book = await c.eval(`(() => {
    const root = ${SIDEBAR};
    if (!root) return null;
    const skip = /^(全部|散页|归档|新分册|分册)/;
    const buttons = [...root.querySelectorAll("button")];
    for (const b of buttons) {
      const t = (b.textContent ?? "").trim();
      if (!t || skip.test(t) || b.getAttribute("aria-label")?.startsWith("管理分册")) continue;
      if (b.getAttribute("aria-label")?.includes("打开分册")) continue;
      return t;
    }
    return null;
  })()`);
  if (book) {
    await c.eval(`(() => {
      const root = ${SIDEBAR};
      const b = [...root.querySelectorAll("button")].find((el) => (el.textContent ?? "").trim().startsWith(${JSON.stringify(book)}));
      b?.click();
    })()`);
    await sleep(1800);
    await c.waitFor(`location.search.includes("view=")`, { timeout: 15000 }).catch(() => {});
    await sleep(1200);
    await shot(`${OUT}/${prefix}-selected-full.png`);
    rect = await c.eval(sidebarRectExpr);
    if (rect) {
      await shot(`${OUT}/${prefix}-selected.png`, {
        x: Math.max(0, rect.x - 16),
        y: Math.max(0, rect.y - 16),
        width: rect.width + 32,
        height: Math.min(rect.height + 32, 1000 - Math.max(0, rect.y - 16)),
      });
    }
  }

  // ④ 375 移动端
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 3200 });
  await c.waitFor(`!!(${SIDEBAR})`, { timeout: 25000 }).catch(() => {});
  await sleep(1600);

  if (VARIANT === "v2") {
    // 抽屉闭:触发按钮
    await shot(`${OUT}/${prefix}-mobile-closed.png`);
    await c.eval(`document.querySelector('[data-sidebar="trigger"]')?.click()`);
    await sleep(1200);
    await c.waitFor(`!!document.querySelector('[data-slot="sheet-content"]')`, { timeout: 10000 }).catch(() => {});
    await sleep(800);
    await shot(`${OUT}/${prefix}-mobile-drawer.png`);
    // 抽屉里再截一次侧栏纸面特写
    const mrect = await c.eval(`(() => { const el = document.querySelector('[data-slot="sheet-content"]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height }; })()`);
    if (mrect) {
      await shot(`${OUT}/${prefix}-mobile-drawer-closeup.png`, { x: mrect.x, y: 0, width: mrect.width, height: Math.min(mrect.height, 812) });
    }
  } else {
    await shot(`${OUT}/${prefix}-mobile.png`);
  }

  return { label, book, rect };
}

const report = [];
try {
  report.push(await capture("main", VARIANT));
} finally {
  await c.close();
}

console.log(JSON.stringify({ base: BASE, variant: VARIANT, report, consoleErrors: consoleErrors.slice(0, 8), hydration }, null, 2));
process.exit(0);
