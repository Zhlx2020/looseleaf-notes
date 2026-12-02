// Phase 13b render 三条验收:TOC 官方形态 / 列表手绘要点 / 分割线手绘虚线。
// 用法: node scripts/verify-render.mjs [BASE] [NOTE_ID]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3014";
const NOTE_ID = process.argv[3] ?? "eYGGF3XfUuZXtqs6XfbP4F";

const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 1100, port: 9379 });
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    errors.push(`[${p.type}] ` + p.args.map((a) => a.value ?? a.description ?? "").join(" "));
  }
});
c.on("Runtime.exceptionThrown", (p) => errors.push("EXC " + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text)));

try {
  await c.goto(`${BASE}/note/${NOTE_ID}`, { waitMs: 3500 });

  /* ---------- ① TOC 官方形态 ---------- */
  const toc = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="本篇目录"]');
      if (!nav) return null;
      const paper = nav.closest('[data-slot="paper"]');
      const links = [...nav.querySelectorAll("a")];
      const active = nav.querySelector('a[aria-current="location"]');
      return {
        stock: paper?.getAttribute("data-stock"),
        linkCount: links.length,
        linkColor: links[0] ? getComputedStyle(links[0]).color : null,
        firstText: links[0]?.textContent.trim() ?? null,
        hasActive: !!active,
        activeBg: active ? getComputedStyle(active).backgroundColor : null,
        activeColor: active ? getComputedStyle(active).color : null,
        activeBold: active ? getComputedStyle(active).fontWeight : null,
        stickyParent: nav.parentElement?.className ?? "",
        tape: !!paper?.querySelector('[data-slot="tape"]'),
      };
    })()
  `);
  ok("① TOC 用 slip 纸(stock=slip)", toc?.stock === "slip", JSON.stringify(toc));
  ok("① TOC 链接是 ll-link 蓝(ink-you)", toc && toc.linkColor === "rgb(44, 79, 158)", `color=${toc?.linkColor}`);
  ok("① TOC 带胶带(tape=corner)", toc?.tape === true);

  // 滚到「无序列表」标题越过 120px 阈值,当前项应变为「无序列表」(官方 useActiveHeading
  // 从 null 起步,只在有标题越过阈值后才高亮 —— 顶部时首项仍未越过阈值,active 为 null 是官方的正确行为)。
  await c.eval(`(() => { const h = [...document.querySelectorAll('.ll-note-prose h2')].find(x => x.textContent.includes('无序列表')); if (h) h.scrollIntoView(); })()`);
  await sleep(700);
  const activeAfterScroll = await c.eval(`
    (() => {
      const a = document.querySelector('nav[aria-label="本篇目录"] a[aria-current="location"]');
      if (!a) return null;
      const cs = getComputedStyle(a);
      return { text: a.textContent.trim(), bg: cs.backgroundColor, color: cs.color, bold: cs.fontWeight };
    })()
  `);
  ok("① 滚过阈值后当前项高亮(aria-current)", activeAfterScroll?.text === "无序列表", JSON.stringify(activeAfterScroll));
  // ll-swipe 黄 = --ll-hi-select = color-mix(--ll-hi 62%, transparent),--ll-hi=#f8dc4c → 248,220,76
  const bgIsHi = activeAfterScroll && /248|0\.9725/.test(activeAfterScroll.bg) && /220|0\.8627/.test(activeAfterScroll.bg) && /76|0\.298/.test(activeAfterScroll.bg);
  ok("① 当前项 ll-swipe 黄底 + 墨色 + 加粗", activeAfterScroll && !!bgIsHi && activeAfterScroll.color === "rgb(42, 36, 32)" && activeAfterScroll.bold === "700", JSON.stringify({ bg: activeAfterScroll?.bg, color: activeAfterScroll?.color, bold: activeAfterScroll?.bold }));

  // 点击「有序列表」应平滑滚动到对应标题
  await c.eval(`(() => { const links = [...document.querySelectorAll('nav[aria-label="本篇目录"] a')]; const t = links.find(a => a.textContent.includes('有序列表')); if (t) t.click(); })()`);
  await sleep(900);
  const scrolled = await c.eval(`
    (() => {
      const h = [...document.querySelectorAll('.ll-note-prose h2, .ll-note-prose h3')].find(x => x.textContent.includes('有序列表'));
      if (!h) return null;
      return { top: h.getBoundingClientRect().top, hash: location.hash };
    })()
  `);
  ok("① 点击平滑滚动到对应标题", !!scrolled && Math.abs(scrolled.top) < 200, JSON.stringify(scrolled));
  ok("① URL hash 同步", !!scrolled && scrolled.hash.startsWith("#"), `hash=${scrolled?.hash}`);

  // 滚动到「分割线」标题,验证 active 跟随(应为「分割线」,不再是第一条)
  await c.eval(`(() => { const h = [...document.querySelectorAll('.ll-note-prose h2, .ll-note-prose h3')].find(x => x.textContent.includes('分割线')); if (h) h.scrollIntoView(); })()`);
  await sleep(700);
  const activeFollow = await c.eval(`
    (() => {
      const a = document.querySelector('nav[aria-label="本篇目录"] a[aria-current="location"]');
      return a?.textContent.trim() ?? null;
    })()
  `);
  ok("① active 跟随滚动(当前项=分割线)", activeFollow === "分割线", `active=${activeFollow}`);

  /* ---------- ② 列表手绘要点 ---------- */
  const list = await c.eval(`
    (() => {
      const ul = document.querySelector('.ll-note-prose ul');
      const ol = document.querySelector('.ll-note-prose ol');
      const ulLi = ul?.querySelector('li');
      const olLi = ol?.querySelector('li');
      const ulBullet = ulLi?.querySelector('.ll-list-bullet svg[data-ink="icon"]');
      const olBullet = olLi?.querySelector('.ll-list-bullet svg[data-ink="icon"]');
      return {
        ulStyle: ul ? getComputedStyle(ul).listStyleType : null,
        olStyle: ol ? getComputedStyle(ol).listStyleType : null,
        ulHasBullet: !!ulBullet,
        olHasBullet: !!olBullet,
        ulIcon: ulBullet?.getAttribute("data-icon") ?? null,
        olIcon: olBullet?.getAttribute("data-icon") ?? null,
        ulAriaHidden: ulBullet?.closest('.ll-list-bullet')?.getAttribute('aria-hidden'),
      };
    })()
  `);
  ok("② ul/ol 原生圆点/数字已去掉(list-style:none)", list?.ulStyle === "none" && list?.olStyle === "none", JSON.stringify({ ul: list?.ulStyle, ol: list?.olStyle }));
  ok("② ul 用 ink 手绘圆点", list?.ulIcon === "dot", `icon=${list?.ulIcon}`);
  ok("② ol 用 ink 手绘对勾", list?.olIcon === "check", `icon=${list?.olIcon}`);
  ok("② 要点符号 aria-hidden", list?.ulAriaHidden === "true");

  /* ---------- ③ 分割线手绘虚线 ---------- */
  const hr = await c.eval(`
    (() => {
      const sep = document.querySelector('.ll-note-prose [data-slot="separator"]');
      const nativeHr = document.querySelector('.ll-note-prose hr');
      return {
        sepExists: !!sep,
        sepVariant: sep?.getAttribute("data-variant") ?? null,
        svgInk: !!sep?.querySelector('svg[data-ink="rule"]'),
        nativeHrCount: document.querySelectorAll('.ll-note-prose hr').length,
      };
    })()
  `);
  ok("③ --- 渲染为 Separator 组件", hr?.sepExists === true, JSON.stringify(hr));
  ok("③ 分割线是虚线变体", hr?.sepVariant === "dashed", `variant=${hr?.sepVariant}`);
  ok("③ 分割线带 ink 笔迹", hr?.svgInk === true);
  ok("③ 无裸 <hr> 残留", hr?.nativeHrCount === 0, `nativeHr=${hr?.nativeHrCount}`);

  /* ---------- ① sticky 吸附 ---------- */
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(700);
  const sticky = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="本篇目录"]');
      const paper = nav?.closest('[data-slot="paper"]');
      if (!paper) return null;
      const box = paper.getBoundingClientRect();
      return { top: Math.round(box.top), inViewport: box.top >= 0 && box.top < 400 };
    })()
  `);
  ok("① TOC sticky 吸附(滚到底仍贴住)", !!sticky && sticky.inViewport, JSON.stringify(sticky));

  /* ---------- 控制台 ---------- */
  await c.goto(`${BASE}/note/${NOTE_ID}`, { waitMs: 2500 });
  const realErrors = errors.filter((e) => !e.includes("Date.now()") && !e.toLowerCase().includes("hydration"));
  const hydration = errors.filter((e) => e.toLowerCase().includes("hydration"));
  ok("控制台 0 error(除既有 Date.now())", realErrors.length === 0, realErrors.join(" | ").slice(0, 400));
  ok("无 hydration 警告", hydration.length === 0, hydration.join(" | ").slice(0, 300));

  await c.screenshot("docs/phase13b-render/shots/after-toc-list-hr.png");
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
