// 任务 4 验证:详情页翻页是 Paper 卡片式(不是纯文字链),保留相邻逻辑。
// 用法: node scripts/verify-pager.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3008";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 1400 });
try {
  // 打开一条非首非尾的笔记(散页里的「可删的笔记」,前后都有笔记)
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  const noteHref = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const a = card?.querySelector("a[href^='/note/']");
      return a ? a.getAttribute("href") : null;
    })()
  `);
  if (!noteHref) throw new Error("找不到测试笔记");
  await c.goto(`${BASE}${noteHref}`, { waitMs: 3000 });

  // 翻页区存在
  const pagerState = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="相邻笔记"]');
      if (!nav) return { found: false };
      const cards = [...nav.querySelectorAll('[data-slot="paper"]')];
      const links = [...nav.querySelectorAll('a')];
      const arrows = [...nav.querySelectorAll('svg[data-icon="arrow-left"], svg[data-icon="arrow-right"]')];
      return {
        found: true,
        cardCount: cards.length,
        linkCount: links.length,
        arrowCount: arrows.length,
        hasPrev: [...nav.querySelectorAll('a')].some((a) => a.getAttribute("aria-label")?.startsWith("上一篇")),
        hasNext: [...nav.querySelectorAll('a')].some((a) => a.getAttribute("aria-label")?.startsWith("下一篇")),
      };
    })()
  `);
  ok("翻页区存在", pagerState.found === true);
  ok("翻页是 Paper 卡片", pagerState.cardCount >= 1, `cards=${pagerState.cardCount}`);
  ok("保留相邻链接(上一篇/下一篇)", pagerState.hasPrev || pagerState.hasNext, JSON.stringify({ prev: pagerState.hasPrev, next: pagerState.hasNext }));
  ok("卡片含手绘箭头图标", pagerState.arrowCount >= 1, `arrows=${pagerState.arrowCount}`);

  await c.screenshot("docs/phase8/shots/6-pager-card.png");
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
