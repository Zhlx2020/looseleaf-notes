// Phase 13b render 验收截图:before/after 对比 + 目录交互。
// 用法: node scripts/shot-render.mjs [BASE] [NOTE_ID] [OUT_DIR]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3014";
const NOTE_ID = process.argv[3] ?? "eYGGF3XfUuZXtqs6XfbP4F";
const OUT = process.argv[4] ?? "docs/phase13b-render/shots";

const c = await launch({ width: 1440, height: 1100, port: 9377 });

try {
  await c.goto(`${BASE}/note/${NOTE_ID}`, { waitMs: 3000 });

  // 目录整体 + 列表/分割线现状
  await c.screenshot(`${OUT}/toc-list-hr.png`);

  // 目录 hover 态(第一项)
  const first = await c.rect('nav[aria-label="本篇目录"] a');
  if (first) {
    await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: first.x, y: first.y, button: "none" });
    await sleep(400);
    await c.screenshot(`${OUT}/toc-hover.png`);
  }

  // 点击第一个目录项(无序列表),验证平滑滚动
  await c.eval(`(() => { const a = document.querySelector('nav[aria-label="本篇目录"] a'); if (a) a.click(); })()`);
  await sleep(900);
  await c.screenshot(`${OUT}/toc-after-click.png`);

  // 滚动到第三项后,看 active 高亮跟随
  await c.eval(`(() => {
    const h = [...document.querySelectorAll('.ll-note-prose h2, .ll-note-prose h3')];
    const t = h.find(x => x.textContent.includes('分割线'));
    if (t) t.scrollIntoView();
  })()`);
  await sleep(700);
  await c.screenshot(`${OUT}/toc-active-follow.png`);

  // 单独截列表圆点与分割线区域(放大看)
  await c.eval(`(() => {
    const hr = document.querySelector('.ll-note-prose hr');
    if (hr) hr.scrollIntoView({ block: 'center' });
  })()`);
  await sleep(500);
  await c.screenshot(`${OUT}/hr-close.png`);
} finally {
  await c.close();
}
console.log("done");
