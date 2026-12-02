// Phase 47 补测:分册视图的签头仍显示(bookTitle),且写卡 / 首卡形制正常。
// 用法:BOOK_ID=<uuid> node scripts/verify-phase47-book.mjs
import { launch, sleep } from "./cdp.mjs";

const BOOK_ID = process.env.BOOK_ID;
if (!BOOK_ID) throw new Error("缺少 BOOK_ID");
const BASE = process.env.BASE ?? "http://localhost:3052";

const c = await launch({ width: 1600, height: 1000, port: 9448 });
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push((p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
});
try {
  await c.goto(`${BASE}/?view=${BOOK_ID}`, { waitMs: 2600 });
  await sleep(900);
  const out = await c.eval(`(() => {
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), left: Math.round(b.left), w: Math.round(b.width) }; };
    const h2 = document.querySelector('section > h2');
    const write = document.querySelector('.ll-write-card');
    const details = document.querySelector('details');
    return {
      header: h2 ? h2.textContent.trim() : null,
      headerRect: r(h2),
      writeTop: write ? Math.round(write.getBoundingClientRect().top) : null,
      tagBarTop: details ? Math.round(details.getBoundingClientRect().top) : null,
      cards: [...document.querySelectorAll('article[data-card-variant]')].slice(0, 4).map((el) => el.getAttribute('data-card-variant')),
      empty: document.body.innerText.includes('这一册还空着'),
    };
  })()`);
  await c.screenshot("docs/phase47/shots/home-1600-bookview.png");
  console.log(JSON.stringify({ out, errors: errors.slice(0, 5) }, null, 2));
} finally {
  await c.close();
}
process.exit(0);
