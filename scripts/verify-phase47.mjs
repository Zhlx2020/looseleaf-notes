// Phase 47 交付量测:三栏顶线对齐 / 网格 / 卡片竖边 / 先整后散 / 装饰预算 / 投影统一。
// 用法:BASE=http://localhost:3052 node scripts/verify-phase47.mjs
import { launch, sleep } from "./cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3052";
const OUT = "docs/phase47/shots";

const c = await launch({ width: 1600, height: 1000, port: 9447 });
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

try {
  await c.goto(`${BASE}/`, { waitMs: 2600 });
  await c.waitFor(`document.querySelectorAll('article[data-card-variant]').length >= 4`, { timeout: 30000 });
  await sleep(1200);

  const report = await c.eval(`(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), left: Math.round(b.left), right: Math.round(b.right), bottom: Math.round(b.bottom), w: Math.round(b.width) }; };
    const grid = [...document.querySelectorAll('main > div')].find((el) => el.className.includes('max-w-[1300px]'));
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    const writeCard = document.querySelector('.ll-write-card');
    const statsPaper = document.querySelector('aside [data-slot="paper"]');
    const cards = [...document.querySelectorAll('article[data-card-variant]')];
    const variants = cards.slice(0, 8).map((el) => el.getAttribute('data-card-variant'));
    // 竖边:三张不同 seed 的卡右缘 x(撕纸卡 vs 索引卡),应为同一条刀切线
    const rightEdges = cards.slice(0, 6).map((el) => Math.round(el.getBoundingClientRect().right * 10) / 10);
    // 装饰预算(首屏):长尾夹(侧栏)+ 桌面回形针 + 卡片回形针
    // 侧栏长尾夹的 data-slot 被覆盖成 sidebar-clip,卡片回形针是 fastener;桌面杂物另算
    const fasteners = [...document.querySelectorAll('[data-slot="sidebar-clip"], [data-slot="fastener"]')].map((el) => ({ kind: el.getAttribute('data-kind') ?? el.getAttribute('data-slot'), ...r(el) }));
    const tapes = [...document.querySelectorAll('[data-slot="tape"]')].map((el) => r(el));
    const desk = document.querySelector('[data-slot="desk-objects"]');
    // 投影:写卡 / 笔记卡 / 统计卡的 --ll-sheet-shadow 解析值
    const shadowOf = (el) => el instanceof Element ? getComputedStyle(el).getPropertyValue('--ll-sheet-shadow').trim() : null;
    const header = [...document.querySelectorAll('section > h2')].map((el) => r(el));
    const tagBar = document.querySelector('details');
    return {
      grid: r(grid),
      viewport: [innerWidth, innerHeight],
      sidebarPaper: r(sidebar),
      writeCard: r(writeCard),
      statsPaper: r(statsPaper),
      firstCards: cards.slice(0, 4).map((el) => ({ variant: el.getAttribute('data-card-variant'), top: Math.round(el.getBoundingClientRect().top) })),
      variants,
      rightEdges,
      fasteners,
      tapes: tapes.length,
      deskObjects: !!desk,
      shadows: { write: shadowOf(writeCard), note: shadowOf(cards[0]), stats: shadowOf(statsPaper) },
      headerAboveList: header,
      tagBarTop: r(tagBar)?.top ?? null,
    };
  })()`);

  // 写卡的投影实际落在 ::before 上,取伪元素算不到 —— 用 ll-paper::before 的 box-shadow 由
  // --ll-sheet-shadow 决定,上面已取变量值;这里补一个可视验证截图即可。

  await c.screenshot(`${OUT}/home-1600-firstscreen.png`);
  await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true })
    .then((res) => {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(`${OUT}/home-1600-full.png`, Buffer.from(res.data, "base64"));
    });
  // 滚到第 4 张卡:撕纸从这张起
  await c.eval(`(() => { const el = document.querySelectorAll('article[data-card-variant]')[3]; const y = el.getBoundingClientRect().top + scrollY - 140; scrollTo(0, y); })()`);
  await sleep(700);
  await c.screenshot(`${OUT}/home-1600-card4-torn.png`);
  await c.eval(`scrollTo(0,0)`);
  await sleep(400);

  // 视口扫描:横向不溢出 + 顶线在 ≥1280 时仍对齐(1600 已在上面详测)
  const sweep = [];
  for (const w of [1440, 1280, 1024, 768, 375]) {
    await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 2, mobile: false });
    await c.goto(`${BASE}/`, { waitMs: 2200 });
    await sleep(700);
    const m = await c.eval(`(() => {
      const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width) }; };
      const write = document.querySelector('.ll-write-card');
      const stats = document.querySelector('aside [data-slot="paper"]');
      const side = document.querySelector('[data-slot="sidebar"]');
      return {
        inner: [innerWidth, innerHeight],
        scrollW: document.documentElement.scrollWidth,
        write: r(write), stats: r(stats), side: r(side),
        writeVariantCount: [...document.querySelectorAll('article[data-card-variant]')].length,
      };
    })()`);
    sweep.push({ w, ...m });
    if (w === 1440) await c.screenshot(`${OUT}/home-1440-firstscreen.png`);
  }
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 2, mobile: false });

  // 视图 / 分册 / 分页:签头只在分册或日期筛选时出现;第 2 页常用标签行回到列表顶部。
  const views = [];
  const bookId = await c.eval(`(() => { const a = [...document.querySelectorAll('nav a[href*="view="]')].find((el) => !/view=(all|loose|archive)/.test(el.getAttribute('href'))); return a ? new URL(a.getAttribute('href'), location.origin).searchParams.get('view') : null; })()`);
  for (const q of ["?view=loose", "?view=archive", "?page=2", bookId ? `?view=${bookId}` : null, "?date=2026-12-02"].filter(Boolean)) {
    await c.goto(`${BASE}/${q}`, { waitMs: 2400 });
    await sleep(600);
    views.push({
      q,
      ...(await c.eval(`(() => {
        const h2 = document.querySelector('section > h2');
        const write = document.querySelector('.ll-write-card');
        const details = document.querySelector('details');
        const firstUl = document.querySelector('ul');
        const firstCard = document.querySelector('article[data-card-variant]');
        return {
          header: h2 ? h2.textContent.trim().slice(0, 20) : null,
          writeTop: write ? Math.round(write.getBoundingClientRect().top) : null,
          tagBarTop: details ? Math.round(details.getBoundingClientRect().top) : null,
          firstCardVariant: firstCard ? firstCard.getAttribute('data-card-variant') : null,
          firstUlPt: firstUl ? getComputedStyle(firstUl).paddingTop : null,
          error: document.body.innerText.includes('出错了') || document.body.innerText.includes('加载失败') || null,
        };
      })()`)),
    });
  }

  console.log(JSON.stringify({ report, sweep, views, errors: errors.slice(0, 8), hydration }, null, 2));
} finally {
  await c.close();
}
process.exit(0);
