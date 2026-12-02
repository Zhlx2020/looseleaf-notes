// Phase 47 交付截图(1600 视口):
//   home-1600-full.png        —— 整页(视口加高到覆盖全部内容,避免 captureBeyondViewport
//                                与 sticky 元素产生的白带 / 纸面未绘制伪影)
//   home-1600-firstscreen.png —— 首屏(三栏顶线 + 前 3 张整洁卡)
//   home-1600-card4-torn.png  —— 第 4 张起撕纸
// 用法:BASE=http://localhost:3052 node scripts/shot-phase47.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3052";
const OUT = "docs/phase47/shots";

const c = await launch({ width: 1600, height: 1000, port: 9449 });
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push((p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

try {
  await c.goto(`${BASE}/`, { waitMs: 2600 });
  await c.waitFor(`document.querySelectorAll('article[data-card-variant]').length >= 4`, { timeout: 30000 });
  await sleep(1600);

  // 首屏
  await c.screenshot(`${OUT}/home-1600-firstscreen.png`);

  // 第 4 张卡(撕纸起点)
  await c.eval(`(() => { const el = document.querySelectorAll('article[data-card-variant]')[3]; scrollTo(0, el.getBoundingClientRect().top + scrollY - 140); })()`);
  await sleep(800);
  await c.screenshot(`${OUT}/home-1600-card4-torn.png`);

  // 整页:把视口加高到文档高度,sticky 元素回到自然位置,再截一张
  const docH = await c.eval(`(() => Math.ceil(document.documentElement.scrollHeight))()`);
  await c.eval(`scrollTo(0,0)`);
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: docH, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 2600 });
  await c.waitFor(`document.querySelectorAll('article[data-card-variant]').length >= 4`, { timeout: 30000 });
  await sleep(1600);
  await c.screenshot(`${OUT}/home-1600-full.png`);

  console.log(JSON.stringify({ docH, errors: errors.slice(0, 6) }, null, 2));
} finally {
  await c.close();
}
process.exit(0);
