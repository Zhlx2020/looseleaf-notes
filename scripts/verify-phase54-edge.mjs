// Phase 54 补充验收:两栏断点(1024 / 768)、空态、详情页不受影响、打印态。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SHOTS = "docs/phase54/shots";

let nextPort = 9350;
async function withPage(opts, fn) {
  const c = await launch({ ...opts, port: nextPort++, hideScrollbars: false });
  const messages = [];
  c.on("Runtime.consoleAPICalled", (p) => {
    if (["error", "warning"].includes(p.type)) messages.push(p.args.map((a) => a.value ?? a.description).join(" "));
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

const report = {};

const probe = `(() => {
  const list = document.querySelector('.ll-col-scroll');
  const de = document.documentElement;
  const card = document.querySelector('article[data-card-variant]');
  const lb = list?.getBoundingClientRect();
  const cb = card?.getBoundingClientRect();
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    docScroll: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight, canScroll: de.scrollHeight > de.clientHeight },
    list: list ? {
      overflowY: getComputedStyle(list).overflowY,
      scrollbarGutter: list.offsetWidth - list.clientWidth,
      scrollWidth: list.scrollWidth, clientWidth: list.clientWidth,
      rect: { x: Math.round(lb.x), w: Math.round(lb.width) },
    } : null,
    card: cb ? { left: Math.round(cb.x), w: Math.round(cb.width) } : null,
    sidebarVisible: (() => { const s = document.querySelector('[data-slot="sidebar"]'); return s ? s.getBoundingClientRect().width > 0 : false; })(),
    rightColVisible: (() => { const a = [...document.querySelectorAll('main aside')].find(x => x.getBoundingClientRect().width > 0); return a ? Math.round(a.getBoundingClientRect().width) : 0; })(),
    horizontalOverflow: de.scrollWidth > de.clientWidth,
  };
})()`;

/* 1024(两栏,无右栏) */
await withPage({ width: 1024, height: 768 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1000);
  report.w1024 = await c.eval(probe);
  report.w1024.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/desktop-1024.png`);
});

/* 768(正好在 md 断点:两栏 + 固定视口) */
await withPage({ width: 768, height: 800 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1000);
  report.w768 = await c.eval(probe);
  report.w768.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/desktop-768.png`);
});

/* 767(刚过断点:应回到整页滚动) */
await withPage({ width: 767, height: 800 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1000);
  report.w767 = await c.eval(probe);
  report.w767.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* 空态(搜索无命中):中列没有滚动容器,页面仍固定 */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.goto(`${BASE}/?q=zzzzzz-no-such-note`, { waitMs: 3500 });
  await sleep(2500);
  report.empty = await c.eval(`(() => {
    const de = document.documentElement;
    const list = document.querySelector('.ll-col-scroll');
    return {
      docScroll: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight },
      listExists: !!list,
      emptyVisible: document.body.innerText.includes('没有') || document.body.innerText.includes('找不到'),
      bodySnippet: document.body.innerText.slice(0, 120).replace(/\\n+/g, ' | '),
    };
  })()`);
  report.empty.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/desktop-1440-empty.png`);
});

/* 详情页不受影响(仍整页滚) */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  const href = await c.eval(`document.querySelector('article[data-card-variant] a[href^="/note/"]')?.getAttribute('href')`);
  await c.goto(`${BASE}${href}`, { waitMs: 3500 });
  await sleep(1500);
  report.detail = await c.eval(`(() => {
    const de = document.documentElement;
    return {
      href: location.pathname,
      docScroll: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight, canScroll: de.scrollHeight > de.clientHeight },
      hasColScroll: !!document.querySelector('.ll-col-scroll'),
    };
  })()`);
  report.detail.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

/* 打印态:首页应回到「一页到底」 */
await withPage({ width: 1440, height: 900 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`, { timeout: 20000 });
  await sleep(1000);
  await c.send("Emulation.setEmulatedMedia", { media: "print" });
  await sleep(500);
  report.print = await c.eval(`(() => {
    const de = document.documentElement;
    const main = document.querySelector('main');
    const list = document.querySelector('.ll-col-scroll');
    return {
      mainOverflow: getComputedStyle(main).overflow,
      mainHeight: Math.round(main.getBoundingClientRect().height),
      listOverflow: getComputedStyle(list).overflow,
      docScroll: { scrollHeight: de.scrollHeight, clientHeight: de.clientHeight },
      cardsVisible: document.querySelectorAll('article[data-card-variant]').length,
    };
  })()`);
  const pdf = await c.send("Page.printToPDF", { printBackground: false });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${SHOTS}/home-print.pdf`, Buffer.from(pdf.data, "base64"));
  report.print.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

console.log(JSON.stringify(report, null, 2));
