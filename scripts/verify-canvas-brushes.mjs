// 验证 Phase 14b 追加:笔刷类型(钢笔/马克笔/铅笔/毛笔)。
//   1) 工具栏出现 4 个笔刷按钮
//   2) 选每种笔刷后,引擎 getStyle 的 strokeWidth / opacity 与映射表一致且互不相同
//   3) 每种笔刷画一笔后,落进场景的 element.strokeWidth / opacity 与 style 一致
//      —— 这是「质感与名称相符」的可程序化证据:宽×透明剖面被写进会被绘制的元素
// 不保存,不污染 memos。
import { launch, sleep } from "./cdp.mjs";

const URL = "http://localhost:3016/spike-canvas";

const EXPECT = {
  pen: { strokeWidth: 1.2, opacity: 100 },
  marker: { strokeWidth: 4, opacity: 55 },
  pencil: { strokeWidth: 1, opacity: 46 },
  brush: { strokeWidth: 5, opacity: 90 },
};
const ORDER = ["pen", "marker", "pencil", "brush"];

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

const DRAW_HELPER = `
window.__drawAt = (y, { pointerType = "mouse" } = {}) => {
  const el = document.querySelector('[aria-label="手绘画板"]');
  const rect = el.getBoundingClientRect();
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    pts.push([rect.left + 80 + t * 520, rect.top + y + Math.sin(t * Math.PI) * 10]);
  }
  const ev = (type, p, buttons) => new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 7, pointerType, isPrimary: true,
    button: 0, buttons, clientX: p[0], clientY: p[1],
    pressure: buttons ? 0.5 : 0, width: 1, height: 1,
  });
  el.dispatchEvent(ev('pointerdown', pts[0], 1));
  for (const p of pts.slice(1)) el.dispatchEvent(ev('pointermove', p, 1));
  el.dispatchEvent(ev('pointerup', pts[pts.length - 1], 0));
};
`;

try {
  await browser.goto(URL, { waitMs: 2500 });
  await browser.waitFor(`!!document.querySelector('#canvas-entry')`);
  await browser.click("#canvas-entry");
  await browser.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(800);
  await browser.eval(DRAW_HELPER);

  // 1) 4 个笔刷按钮
  const brushCount = await browser.eval(`document.querySelectorAll('[id^="brush-"]').length`);
  ok(`笔刷 4 种 (实际 ${brushCount})`, brushCount === 4);

  // 2)+3) 逐个选笔刷:断言 style,再画一笔,断言写进场景元素
  const seenWidths = new Set();
  const ys = [110, 210, 310, 410];
  for (let i = 0; i < ORDER.length; i++) {
    const id = ORDER[i];
    await browser.click(`#brush-${id}`);
    await sleep(200);

    const style = await browser.eval(`window.__canvasHandle?.getStyle?.()`);
    const exp = EXPECT[id];
    const swOk = Math.abs((style?.strokeWidth ?? -1) - exp.strokeWidth) < 1e-6 && style?.opacity === exp.opacity;
    ok(`${id} getStyle 匹配映射 (w=${style?.strokeWidth}, o=${style?.opacity})`, swOk);
    if (swOk) seenWidths.add(exp.strokeWidth.toFixed(2));

    // 画一笔
    const before = await browser.eval(`window.__canvasHandle?.getScene?.().elements.length ?? 0`);
    await browser.eval(`window.__drawAt(${ys[i]})`);
    await sleep(260);
    const el = await browser.eval(`(() => {
      const els = window.__canvasHandle?.getScene?.().elements ?? [];
      const f = [...els].reverse().find((e) => e.type === 'freedraw');
      const last = els[els.length - 1];
      return last ? { type: last.type, strokeWidth: last.strokeWidth, opacity: last.opacity } : null;
    })()`);
    const after = await browser.eval(`window.__canvasHandle?.getScene?.().elements.length ?? 0`);
    const drewOk =
      after > before &&
      el &&
      el.type === "freedraw" &&
      Math.abs((el.strokeWidth ?? -1) - exp.strokeWidth) < 1e-6 &&
      el.opacity === exp.opacity;
    ok(
      `${id} 画一笔写入场景 (w=${el?.strokeWidth}, o=${el?.opacity})`,
      drewOk,
    );
  }

  // 4) 四种宽度互不相同(质感剖面确实分开)
  ok(`四种笔刷宽度互异 (${[...seenWidths].join(", ")})`, seenWidths.size === 4);

  await browser.screenshot("docs/phase14b/shots/4-brush-strokes.png");

  console.log(`\n结果: ${pass} 过 / ${fail} 败`);
  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
  if (fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
