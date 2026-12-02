// 验证 Phase 14b 追加:图形填充(空心/实心 + 填充色板)。
//   1) 空心:画矩形,元素 backgroundColor 应为 "transparent"
//   2) 实心 + 选填色:画矩形/椭圆,元素 backgroundColor 应等于所选填色
//   3) 点击填充色自动切到实心
//   4) 截图 before(空心)/ after(实心)对比
// 不保存,不污染 memos。
import { launch, sleep } from "./cdp.mjs";

const URL = "http://localhost:3016/spike-canvas";

const browser = await launch({ width: 1360, height: 980 });
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

let pass = 0;
let fail = 0;
const ok = (name, cond) => {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
};

// 用合成 PointerEvent 画形状(shape 工具靠 down+up 提交,与真实指针同路径)
const SHAPE_HELPER = `
window.__shape = (x1, y1, x2, y2) => {
  const el = document.querySelector('[aria-label="手绘画板"]');
  const r = el.getBoundingClientRect();
  const P = (x, y) => [r.left + x, r.top + y];
  const pts = [P(x1, y1), P((x1+x2)/2, (y1+y2)/2), P(x2, y2)];
  const ev = (type, p, buttons) => new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 9, pointerType: "mouse", isPrimary: true,
    button: 0, buttons, clientX: p[0], clientY: p[1],
    pressure: buttons ? 0.5 : 0, width: 1, height: 1,
  });
  el.dispatchEvent(ev('pointerdown', pts[0], 1));
  for (const p of pts.slice(1)) el.dispatchEvent(ev('pointermove', p, 1));
  el.dispatchEvent(ev('pointerup', pts[pts.length - 1], 0));
};
window.__lastShape = () => {
  const els = window.__canvasHandle?.getScene?.().elements ?? [];
  const s = [...els].reverse().find((e) => e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond');
  return s ? { type: s.type, bg: s.backgroundColor, stroke: s.strokeColor } : null;
};
window.__clear = () => {
  const h = window.__canvasHandle;
  if (!h) return;
  const ids = h.getScene().elements.map((e) => e.id);
  if (ids.length) { h.setSelection(ids); h.deleteSelection(); h.setSelection([]); }
};
`;

try {
  await browser.goto(URL, { waitMs: 2500 });
  await browser.waitFor(`!!document.querySelector('#canvas-entry')`);
  await browser.click("#canvas-entry");
  await browser.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(800);
  await browser.eval(SHAPE_HELPER);

  // ---- BEFORE:清空后画空心矩形 + 空心椭圆 ----
  await browser.eval(`window.__clear()`);
  await sleep(300);
  await browser.click("#fill-hollow");
  await browser.click("#tool-rectangle");
  await sleep(150);
  await browser.eval(`window.__shape(120, 120, 360, 300)`);
  await sleep(240);
  const hollowRect = await browser.eval(`window.__lastShape()`);
  ok(`空心矩形 backgroundColor=transparent (实际 ${hollowRect?.bg})`, hollowRect?.bg === "transparent");

  await browser.click("#tool-ellipse");
  await sleep(120);
  await browser.eval(`window.__shape(420, 120, 660, 300)`);
  await sleep(240);
  const hollowEllipse = await browser.eval(`window.__lastShape()`);
  ok(
    `空心椭圆 backgroundColor=transparent (实际 ${hollowEllipse?.bg})`,
    hollowEllipse?.type === "ellipse" && hollowEllipse?.bg === "transparent",
  );
  await browser.screenshot("docs/phase14b/shots/5-fill-before.png");

  // ---- AFTER:清空后同样几何,实心 + 选填充色 ----
  await browser.eval(`window.__clear()`);
  await sleep(300);
  await browser.click("#fill-solid");
  await sleep(150);
  // 实心后填充色板出现,选天蓝
  await browser.click("#fill-color-sky");
  await sleep(200);
  const styleBg = await browser.eval(`window.__canvasHandle?.getStyle?.().backgroundColor`);
  ok(`实心 getStyle backgroundColor 非透明 (实际 ${styleBg})`, !!styleBg && styleBg !== "transparent");

  await browser.click("#tool-rectangle");
  await sleep(120);
  await browser.eval(`window.__shape(120, 120, 360, 300)`);
  await sleep(240);
  const solidRect = await browser.eval(`window.__lastShape()`);
  ok(
    `实心矩形 backgroundColor=${styleBg} (实际 ${solidRect?.bg})`,
    solidRect?.bg === styleBg && solidRect?.bg !== "transparent",
  );

  await browser.click("#tool-ellipse");
  await sleep(120);
  await browser.eval(`window.__shape(420, 120, 660, 300)`);
  await sleep(240);
  const solidEllipse = await browser.eval(`window.__lastShape()`);
  ok(
    `实心椭圆 backgroundColor=${styleBg} (实际 ${solidEllipse?.bg})`,
    solidEllipse?.type === "ellipse" && solidEllipse?.bg === styleBg,
  );

  // 实心时再换一个填充色:getStyle().backgroundColor 应随之更新
  const tealHex = await browser.eval(
    `(() => {
      const c = getComputedStyle(document.querySelector('#fill-color-teal span')).backgroundColor;
      const m = c.match(/\\d+/g);
      return m && m.length >= 3 ? '#' + m.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('') : c;
    })()`,
  );
  await browser.click("#fill-color-teal");
  await sleep(180);
  const styleBg2 = await browser.eval(`window.__canvasHandle?.getStyle?.().backgroundColor`);
  ok(`换填充色后 getStyle 更新 (teal=${tealHex} 实际 ${styleBg2})`, styleBg2 === tealHex);

  // 空心 / 实心切换:空心时填充色板隐藏,实心时出现
  await browser.click("#fill-hollow");
  await sleep(150);
  const hollowActive = await browser.eval(
    `document.querySelector('#fill-hollow')?.getAttribute('aria-pressed')`,
  );
  const swatchesInHollow = await browser.eval(`document.querySelectorAll('[id^="fill-color-"]').length`);
  ok(`空心态 active 且隐藏填充色板 (active=${hollowActive}, 色板=${swatchesInHollow})`, hollowActive === "true" && swatchesInHollow === 0);

  await browser.click("#fill-solid");
  await sleep(150);
  const swatchesInSolid = await browser.eval(`document.querySelectorAll('[id^="fill-color-"]').length`);
  ok(`实心态显示 9 色填充色板 (实际 ${swatchesInSolid})`, swatchesInSolid === 9);

  await browser.screenshot("docs/phase14b/shots/6-fill-after.png");

  console.log(`\n结果: ${pass} 过 / ${fail} 败`);
  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
  if (fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
