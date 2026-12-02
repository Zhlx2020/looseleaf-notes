// Phase 40 功能移植验证(v2 = 官方 sidebar):只开菜单/对话框,不真正改数据。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3045";
const c = await launch({ width: 1440, height: 1000, port: 9451 });
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push((p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
});
c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"));

const result = {};
try {
  await c.goto(`${BASE}/`, { waitMs: 3200 });
  await c.waitFor(`!!document.querySelector('[data-slot="sidebar"]')`, { timeout: 25000 });
  await sleep(1200);

  result.rows = await c.eval(`[...document.querySelectorAll('[data-sidebar="menu-button"]')].map((b) => ({ text: b.textContent.trim(), active: b.getAttribute('data-active'), current: b.getAttribute('aria-current') }))`);
  result.actionCount = await c.eval(`document.querySelectorAll('[data-sidebar="menu-action"]').length`);

  // 1) 管理菜单(portal)打开 → 重命名对话框 → 取消 → 焦点归还
  await c.eval(`document.querySelector('[data-sidebar="menu-action"]')?.click()`);
  await sleep(500);
  result.menuOpen = await c.eval(`!!document.querySelector('[role="menu"]')`);
  result.menuItems = await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim())`);
  await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.includes('重命名'))?.click()`);
  await sleep(600);
  result.renameDialog = await c.eval(`(() => { const d = document.querySelector('[role="dialog"]'); return d ? d.getAttribute('aria-label') : null; })()`);
  await c.eval(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === '取消')?.click()`);
  await sleep(600);
  result.dialogClosed = await c.eval(`!document.querySelector('[role="dialog"]')`);
  result.focusReturned = await c.eval(`document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName`);

  // 2) + 新分册 行内输入(Esc 取消,不创建)
  await c.eval(`[...document.querySelectorAll('[data-sidebar="menu-button"]')].find((b) => b.textContent.includes('新分册'))?.click()`);
  await sleep(500);
  result.newBookInput = await c.eval(`!!document.querySelector('input[aria-label="新分册名"]')`);
  await c.eval(`(() => { const i = document.querySelector('input[aria-label="新分册名"]'); i?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); })()`);
  await sleep(500);
  result.newBookInputClosed = await c.eval(`!document.querySelector('input[aria-label="新分册名"]')`);

  // 3) 日历筛选:点一个可用的日子 → date= 参数
  const day = await c.eval(`(() => { const b = [...document.querySelectorAll('[data-slot="sidebar"] button')].find((el) => el.getAttribute('data-day') && !el.disabled); return b ? b.getAttribute('data-day') : null; })()`);
  if (day) {
    await c.eval(`(() => { const b = [...document.querySelectorAll('[data-slot="sidebar"] button')].find((el) => el.getAttribute('data-day') === ${JSON.stringify(day)}); b?.click(); })()`);
    await sleep(1800);
    result.calendarUrl = await c.eval(`location.search`);
  } else {
    result.calendarUrl = "no day button found";
  }

  // 4) 移动端抽屉开 / Esc 关
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: false });
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await sleep(1200);
  result.mobileTrigger = await c.eval(`!!document.querySelector('[data-sidebar="trigger"]')`);
  await c.eval(`document.querySelector('[data-sidebar="trigger"]')?.click()`);
  await sleep(900);
  result.mobileSheetOpen = await c.eval(`!!document.querySelector('[data-slot="sheet-content"]')`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(900);
  result.mobileSheetClosed = await c.eval(`!document.querySelector('[data-slot="sheet-content"]')`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ base: BASE, result, errors: errors.slice(0, 8) }, null, 2));
process.exit(0);
