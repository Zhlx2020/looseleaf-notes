// Phase 37 验收:标签去重、375 窄屏卡片宽度、登录态。
// 用法: node scripts/verify-phase37.mjs [base]
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3042";
const NOTE = "HGGAqe9hXYCnUcGEUa4cSz";
const SHOTS = "docs/phase37/shots";

const cookieRaw = readFileSync("p37-session-cookie.txt", "utf8").trim();
const eq = cookieRaw.indexOf("=");
const cookie = { name: cookieRaw.slice(0, eq), value: cookieRaw.slice(eq + 1) };

// 每次 launch 用不同 CDP 端口:上一个 Chrome 退出有延迟,复用 9333 可能连到旧实例,
// 导致设备尺寸(375/1440)串台。
let nextPort = 9333;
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
    await c.send("Network.enable");
    await c.send("Network.setCookie", { ...cookie, domain: "localhost", path: "/", httpOnly: true });
    await fn(c, messages);
  } finally {
    await c.close();
  }
}

const report = {};

/** dev 的 Next 指示器是固定左下角的黑色 N 圆钮,不属于页面;截图前隐掉。 */
async function hideDevIndicator(c) {
  await c.eval(`(() => {
    const style = document.createElement('style');
    style.textContent = 'nextjs-portal { display: none !important; }';
    document.head.appendChild(style);
    return true;
  })()`);
}

// 1) 详情页标签去重(1440)
await withPage({ width: 1440, height: 1000 }, async (c, messages) => {
  await c.goto(`${BASE}/note/${NOTE}`, { waitMs: 3000 });
  await c.waitFor(`document.querySelector('.ll-note-prose') !== null`);
  await sleep(800);
  const stats = await c.eval(`(() => ({
    extractedTagRows: document.querySelectorAll('.ll-note-tags').length,
    inlineTags: [...document.querySelectorAll('.ll-note-prose a[data-tag]')].map(a => a.getAttribute('data-tag')),
    title: document.querySelector('h1')?.innerText?.trim() ?? '',
  }))()`);
  report.detail = stats;
  report.detail.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/detail-tags-dedup.png`);

  // 正文末尾的内联标签(证明去重后仍保留)
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(600);
  await c.screenshot(`${SHOTS}/detail-tags-inline.png`);
});

// 2) 375 窄屏卡片宽度
await withPage({ width: 375, height: 812 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`);
  await sleep(800);
  const stats = await c.eval(`(() => {
    const cards = [...document.querySelectorAll('article[data-card-variant]')];
    const write = document.querySelector('a[aria-label="写一张新笔记"]');
    return {
      viewport: window.innerWidth,
      cardCount: cards.length,
      cardWidths: cards.map(el => Math.round(el.getBoundingClientRect().width * 10) / 10),
      writeCardWidth: write ? Math.round(write.getBoundingClientRect().width * 10) / 10 : null,
      shelfToggleVisible: (() => {
        const b = document.querySelector('[aria-controls="shelf-dock"]');
        return b ? b.getBoundingClientRect().width > 0 : false;
      })(),
      navCount: document.querySelectorAll('nav[aria-label="分册"]').length,
      shelfDockDisplay: (() => {
        const d = document.getElementById('shelf-dock');
        return d ? getComputedStyle(d).display : null;
      })(),
    };
  })()`);
  report.mobile = stats;
  report.mobile.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/home-375.png`);

  // 展开「分册」抽屉再截一张(确认折叠导航仍可达)
  await c.eval(`(() => { const b = document.querySelector('[aria-controls="shelf-dock"]'); if (b) b.click(); return true; })()`);
  await sleep(500);
  report.mobile.drawer = await c.eval(`(() => {
    const nav = document.querySelector('nav[aria-label="分册"]');
    const dock = document.getElementById('shelf-dock');
    const btn = document.querySelector('[aria-controls="shelf-dock"]');
    return {
      dockDisplay: dock ? getComputedStyle(dock).display : null,
      navWidth: nav ? Math.round(nav.getBoundingClientRect().width) : null,
      navPosition: nav ? getComputedStyle(nav).position : null,
      ariaExpanded: btn ? btn.getAttribute('aria-expanded') : null,
    };
  })()`);
  await c.screenshot(`${SHOTS}/home-375-shelf-open.png`);
});

// 2b) 桌面两栏未被窄屏修复破坏(1440)
await withPage({ width: 1440, height: 1000 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`document.querySelector('article[data-card-variant]') !== null`);
  await sleep(500);
  report.desktop = await c.eval(`(() => {
    const navs = [...document.querySelectorAll('nav[aria-label="分册"]')];
    const nav = navs.find(n => n.getBoundingClientRect().width > 0);
    const card = document.querySelector('article[data-card-variant]');
    return {
      viewport: window.innerWidth,
      navCount: navs.length,
      visibleNavWidth: nav ? Math.round(nav.getBoundingClientRect().width) : null,
      visibleNavPosition: nav ? getComputedStyle(nav).position : null,
      cardWidth: card ? Math.round(card.getBoundingClientRect().width) : null,
      shelfToggleVisible: (() => {
        const b = document.querySelector('[aria-controls="shelf-dock"]');
        return b ? b.getBoundingClientRect().width > 0 : false;
      })(),
      shelfDockDisplay: (() => {
        const d = document.getElementById('shelf-dock');
        return d ? getComputedStyle(d).display : null;
      })(),
    };
  })()`);
  report.desktop.console = messages.filter((m) => !m.includes("Failed to load resource"));
});

// 3) 登录态(顶栏显示当前用户)
await withPage({ width: 1280, height: 800 }, async (c, messages) => {
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  await c.waitFor(`document.body.innerText.includes('P37 演示')`, { timeout: 8000 }).catch(() => false);
  const stats = await c.eval(`(() => ({
    loggedInName: document.body.innerText.includes('P37 演示'),
    loginLink: [...document.querySelectorAll('a')].some(a => a.innerText.trim() === '登录'),
  }))()`);
  report.login = stats;
  report.login.console = messages.filter((m) => !m.includes("Failed to load resource"));
  await hideDevIndicator(c);
  await c.screenshot(`${SHOTS}/login-home.png`);
});

console.log(JSON.stringify(report, null, 2));
