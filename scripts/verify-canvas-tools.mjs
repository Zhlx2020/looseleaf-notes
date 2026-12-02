// 验证 Phase 14b 画板增强:
//   1) 工具栏 9 色(7+2 新增印章色)、3 档粗细、图标化 + 快捷键 tooltip
//   2) 快捷键:B 笔 / E 橡皮 / 1-9 选色 / Space 抓手提示
// 只做只读 + 键盘检查,不画不保存,不污染 memos。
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

try {
  await browser.goto(URL, { waitMs: 2500 });
  await browser.waitFor(`!!document.querySelector('#canvas-entry')`);
  await browser.click("#canvas-entry");
  await browser.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(800);

  // 1) 色板:9 枚(含新增 sky/teal)
  const penCount = await browser.eval(`document.querySelectorAll('[data-pen-index]').length`);
  ok(`色板 9 色 (实际 ${penCount})`, penCount === 9);
  await browser.screenshot("docs/phase14b/shots/1-toolbar-palette.png");

  // 2) 粗细:3 档
  const sizeCount = await browser.eval(`document.querySelectorAll('[id^="size-"]').length`);
  ok(`粗细 3 档 (实际 ${sizeCount})`, sizeCount === 3);

  // 3) 工具图标化:pen 工具按钮内含 svg(ink 图标)
  const penHasSvg = await browser.eval(`!!document.querySelector('#tool-pen svg')`);
  ok("工具按钮图标化(pen 含 svg)", penHasSvg);

  // 4) 橡皮与笔按钮存在
  const hasEraser = await browser.eval(`!!document.querySelector('#tool-eraser')`);
  ok("橡皮按钮存在", hasEraser);

  // 5) 快捷键 tooltip 标注:真实鼠标 hover pen 按钮(radix 依赖真实 pointer 事件)
  const penRect = await browser.rect("#tool-pen");
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: penRect.x, y: penRect.y, button: "none" });
  await sleep(900);
  const tooltipVisible = await browser.eval(
    `!!document.querySelector('[data-slot="tooltip-content"]')`,
  );
  ok("tooltip 悬停出现", tooltipVisible);
  if (tooltipVisible) {
    const tooltipText = await browser.eval(
      `document.querySelector('[data-slot="tooltip-content"]').textContent`,
    );
    console.log("    tooltip 内容:", tooltipText);
    await browser.screenshot("docs/phase14b/shots/2-tooltip.png");
  }

  // 6) 快捷键:B -> pen,E -> eraser,2 -> 第 2 色
  const press = async (key, code, vk) => {
    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk });
    await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
    await sleep(180);
  };

  await press("e", "KeyE", 69);
  let activeTool = await browser.eval(
    `document.querySelector('[aria-pressed="true"][id^="tool-"]')?.id`,
  );
  ok(`快捷键 E 切橡皮 (实际 ${activeTool})`, activeTool === "tool-eraser");

  await press("b", "KeyB", 66);
  activeTool = await browser.eval(
    `document.querySelector('[aria-pressed="true"][id^="tool-"]')?.id`,
  );
  ok(`快捷键 B 切笔 (实际 ${activeTool})`, activeTool === "tool-pen");

  // 数字选色:2 -> 红(pen-red 的按钮 aria-pressed)
  await press("2", "Digit2", 50);
  const activeColor = await browser.eval(
    `document.querySelector('#pen-red[aria-pressed="true"]')?.id`,
  );
  ok(`快捷键 2 选第 2 色红 (实际 ${activeColor})`, activeColor === "pen-red");

  // 7) Space 抓手提示(用 class 判断,不受 transition 中间态影响)
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
  await sleep(400);
  const hintVisible = await browser.eval(
    `(() => { const el = document.querySelector('[data-slot="canvas-pan-hint"]'); return el && el.classList.contains('opacity-100'); })()`,
  );
  ok("Space 按住时抓手提示出现", hintVisible === true);
  await browser.screenshot("docs/phase14b/shots/3-space-grab-hint.png");
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
  await sleep(300);
  const hintHidden = await browser.eval(
    `(() => { const el = document.querySelector('[data-slot="canvas-pan-hint"]'); return el && el.classList.contains('opacity-0'); })()`,
  );
  ok("松开 Space 抓手提示消失", hintHidden === true);

  // 8) 撤销/重做按钮 tooltip 有 Ctrl+Z 标注(仅检查 aria-label)
  const undoLabel = await browser.eval(`document.querySelector('[aria-label^="撤销"]')?.getAttribute('aria-label')`);
  ok(`撤销键标注 (${undoLabel})`, /Ctrl\+Z/.test(undoLabel ?? ""));

  console.log(`\n结果: ${pass} 过 / ${fail} 败`);
  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
  if (fail > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
