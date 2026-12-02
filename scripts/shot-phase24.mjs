// Phase 24 交付截图 + 配比统计:scrap 50 / pad 40 / index 10。
// 用法:BASE=http://localhost:3029 node scripts/shot-phase24.mjs
// 只读取现有笔记,不创建 / 删除任何数据。
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3029";
const OUT = "docs/phase24/shots";

mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1440, height: 1900, port: 9424 });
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

async function clipShot(path, rect, pad = 10) {
  const clip = {
    x: Math.max(0, rect.x - pad),
    y: Math.max(0, rect.y - pad),
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
    scale: 1,
  };
  const r = await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, clip });
  writeFileSync(path, Buffer.from(r.data, "base64"));
}

const probe = `(() => {
  const cards = [...document.querySelectorAll("[data-card-variant]")];
  const byVariant = {};
  const rows = cards.map((el) => {
    const r = el.getBoundingClientRect();
    const h2 = el.querySelector("h2");
    const p = el.querySelector("p");
    const titleRect = h2 ? h2.getBoundingClientRect() : null;
    const summaryRect = p ? p.getBoundingClientRect() : null;
    return {
      variant: el.getAttribute("data-card-variant"),
      stock: el.getAttribute("data-stock"),
      edge: el.getAttribute("data-edge"),
      hasClip: !!el.querySelector('[data-slot="fastener"]'),
      href: el.querySelector("h2 a")?.getAttribute("href") ?? null,
      y: Math.round(r.y + window.scrollY),
      w: Math.round(r.width),
      h: Math.round(r.height),
      titleTop: titleRect ? Math.round(titleRect.top + window.scrollY) : null,
      titleBottom: titleRect ? Math.round(titleRect.bottom + window.scrollY) : null,
      summaryTop: summaryRect ? Math.round(summaryRect.top + window.scrollY) : null,
      summaryBottom: summaryRect ? Math.round(summaryRect.bottom + window.scrollY) : null,
    };
  });
  for (const row of rows) byVariant[row.variant] = (byVariant[row.variant] ?? 0) + 1;
  return {
    count: cards.length,
    byVariant,
    rows,
    page: new URL(location.href).searchParams.get("page") ?? "1",
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
  };
})()`;

async function shotCard(pageNo, row, path) {
  await c.goto(`${BASE}/${pageNo === 1 ? "" : `?page=${pageNo}`}`, { waitMs: 2200 });
  await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 20000 });
  await sleep(900);
  await c.eval(`window.scrollTo(0, ${Math.max(0, row.y - 160)})`);
  await sleep(600);
  const rect = await c.eval(`(() => {
    const cards = [...document.querySelectorAll('[data-card-variant]')];
    for (const el of cards) {
      if (el.querySelector("h2 a")?.getAttribute("href") === ${JSON.stringify(row.href)}) {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }
    }
    return null;
  })()`);
  if (rect) await clipShot(`${OUT}/${path}`, rect, 26);
}

const report = { pages: [] };
try {
  // 1) 首页第一屏
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 25000 });
  await sleep(1400);
  await c.screenshot(`${OUT}/1-card-stream.png`);
  const page1 = await c.eval(probe);
  report.pages.push(page1);

  // 2) 翻完 4 页,凑 20 张做配比统计
  for (let page = 2; page <= 4; page++) {
    await c.goto(`${BASE}/?page=${page}`, { waitMs: 2200 });
    await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 20000 });
    await sleep(800);
    report.pages.push(await c.eval(probe));
  }
  const all = report.pages.flatMap((p) => p.rows);
  const stats = {};
  for (const row of all) stats[row.variant] = (stats[row.variant] ?? 0) + 1;
  report.sample = { total: all.length, byVariant: stats };
  report.clips = all.filter((r) => r.hasClip).length;

  // 3) 三种形制同屏的一页(优先取含全三种的页)
  const trio = report.pages.find((p) => p.byVariant.scrap && p.byVariant.pad && p.byVariant.index);
  if (trio) {
    await c.goto(`${BASE}/?page=${trio.page}`, { waitMs: 2200 });
    await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 20000 });
    await sleep(1200);
    await c.screenshot(`${OUT}/1b-three-variants.png`);
    report.trioPage = trio.page;
  }

  // 4) 形制特写:scrap / pad(各取首次出现的页)
  const scrapPage = report.pages.find((p) => p.rows.some((r) => r.variant === "scrap"));
  const padPage = report.pages.find((p) => p.rows.some((r) => r.variant === "pad"));
  if (scrapPage) await shotCard(scrapPage.page, scrapPage.rows.find((r) => r.variant === "scrap"), "2-scrap-closeup.png");
  if (padPage) await shotCard(padPage.page, padPage.rows.find((r) => r.variant === "pad"), "3-pad-closeup.png");

  // 5) 稳定性:回首页,同一 href 的形制是否与首次一致
  await c.goto(`${BASE}/`, { waitMs: 2200 });
  await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 20000 });
  const again = await c.eval(probe);
  const before = new Map(page1.rows.map((r) => [r.href, r.variant]));
  report.stable = again.rows.every((r) => !before.has(r.href) || before.get(r.href) === r.variant);
  report.stableDetail = again.rows.map((r) => ({ href: r.href, was: before.get(r.href), now: r.variant }));

  // 6) 375 窄屏抽查
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  await c.waitFor(`!!document.querySelector("[data-card-variant]")`, { timeout: 20000 });
  await sleep(900);
  await c.screenshot(`${OUT}/4-375-narrow.png`);
  report.narrow = await c.eval(probe);
} finally {
  await c.close();
}

console.log(JSON.stringify({ base: BASE, report, consoleErrors: consoleErrors.slice(0, 8), hydration }, null, 2));
process.exit(0);
