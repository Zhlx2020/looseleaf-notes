// Phase 13b 交付截图:B1 lightbox 打开态 / B2 官网式 pager(hover 态)。
// 用法: node scripts/shot-phase13b.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3014";
const c = await launch({ width: 1440, height: 1100, port: 9355 });

try {
  // B1:图片铺满 + lightbox 打开态(横版图,比例可见)
  await c.goto(`${BASE}/note/hi4fHxrXLCaEyDoAznG5B4`, { waitMs: 3000 });
  const trig = await c.rect(`[data-slot="polaroid-image"] [role="button"]`);
  await c.clickAt(trig.x, trig.y);
  await sleep(600);
  await c.screenshot("docs/phase13b/shots/b1-lightbox-open.png");
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);

  // B1:铺满后的两张宝丽来(正方形图 + 横版画板图,均列宽、原比例)
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(500);
  await c.screenshot("docs/phase13b/shots/b1-polaroid-fill-canvas.png");

  // B2:官网式 pager(下一篇 hover 态:黄扫 + 箭头位移)—— 只 mouseMoved,不点击
  await c.goto(`${BASE}/note/hi4fHxrXLCaEyDoAznG5B4`, { waitMs: 2500 });
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(400);
  const nextRect = await c.rect(`nav[aria-label="相邻笔记"] a[rel="next"]`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: nextRect.x + 180, y: nextRect.y, button: "none" });
  await sleep(500);
  await c.screenshot("docs/phase13b/shots/b2-pager-official.png");

  // B3:首页一页 10 条 + 分页条
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.screenshot("docs/phase13b/shots/b3-page-size-10.png", );
} finally {
  await c.close();
}
console.log("done");
