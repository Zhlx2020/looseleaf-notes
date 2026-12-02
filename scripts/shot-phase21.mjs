// Phase 21 交付截图 + 量测:跨批注边界搜索命中 + 「本地补充结果」标注。
// 用法:BASE=http://localhost:3026 node scripts/shot-phase21.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3026";
const OUT = "docs/phase21/shots";
const ID = process.env.NOTE_ID ?? readFileSync("scripts/seed-phase21-id.txt", "utf8").trim();
const QUERY = "天气很好";

mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1440, height: 1400, port: 9415 });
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

const report = {};
try {
  const url = `${BASE}/?q=${encodeURIComponent(QUERY)}`;
  await c.goto(url, { waitMs: 2500 });
  await c.waitFor(`!!document.querySelector('section[aria-label="本地补充结果"]')`, { timeout: 25000 });

  report.page = await c.eval(`(() => {
    const section = document.querySelector('section[aria-label="本地补充结果"]');
    const label = section.querySelector('p')?.textContent.trim() ?? '';
    const supplementHrefs = [...section.querySelectorAll('a[href^="/note/"]')].map(a => a.getAttribute('href'));
    const allCards = [...document.querySelectorAll('[data-card-variant]')];
    const supplementCards = [...section.querySelectorAll('[data-card-variant]')];
    const marks = [...section.querySelectorAll('mark')].map(m => m.textContent);
    return {
      label,
      supplementCards: supplementCards.length,
      serverCards: allCards.length - supplementCards.length,
      hrefs: [...new Set(supplementHrefs)],
      hasDemoNote: supplementHrefs.includes('/note/${ID}'),
      marks: [...new Set(marks)],
      labelColor: getComputedStyle(section.querySelector('p')).color,
    };
  })()`);

  // 整页截图:服务端结果(2 条)+ 本地补充结果(1 条,含高亮)
  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(1600);
  await c.screenshot(`${OUT}/1-cross-annotation-hit.png`);

  // 补充结果区域特写:标注 + 高亮命中(滚到区域顶部,普通视口截图)
  await c.eval(`(() => {
    const s = document.querySelector('section[aria-label="本地补充结果"]');
    window.scrollTo(0, Math.max(0, s.getBoundingClientRect().top + window.scrollY - 220));
  })()`);
  await sleep(800);
  const rect = await c.eval(`(() => {
    const s = document.querySelector('section[aria-label="本地补充结果"]');
    const r = s.getBoundingClientRect();
    return { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 12), width: r.width + 24, height: r.height + 24 };
  })()`);
  const clip = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
    clip: { ...rect, scale: 1 },
  });
  writeFileSync(`${OUT}/2-supplement-region.png`, Buffer.from(clip.data, "base64"));
} finally {
  await c.close();
}

console.log(JSON.stringify({ id: ID, query: QUERY, report, errors: errors.slice(0, 6), hydration }, null, 2));
process.exit(0);
