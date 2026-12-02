// 验证画板:打开 → 画(笔迹/矩形/箭头/文字)→ 保存 → Memos API 查附件 → 重开确认场景读回。
//
// 注意:CDP 的 Input.dispatchMouseEvent 生成的 pointermove 在这个引擎里不被采信
// (矩形/箭头只用 down+up 所以没事,自由笔迹要靠 move 采点)。
// 所以绘制统一用**合成 PointerEvent** 直接打到画布元素上 —— 这与真实指针事件同一条处理路径。
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const NOTE_ID = "nK5wAhcaY3z9B8gMGRMAXk";
const URL = "http://localhost:3002/spike-canvas";

const env = readFileSync("../app/.env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();
const memo = async () =>
  (await fetch(`${BASE}/api/memos/${NOTE_ID}`, { headers: { Authorization: `Bearer ${PAT}` } })).json();

const browser = await launch({ width: 1360, height: 980 });
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

const DRAW_HELPER = `
window.__draw = (points, { pointerType = "mouse" } = {}) => {
  const el = document.querySelector('[aria-label="手绘画板"]');
  const rect = el.getBoundingClientRect();
  const ev = (type, p, buttons) => new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 7, pointerType, isPrimary: true,
    button: 0, buttons,
    clientX: p[0], clientY: p[1],
    pressure: buttons ? 0.5 : 0, width: 1, height: 1,
  });
  el.dispatchEvent(ev('pointerdown', points[0], 1));
  for (const p of points.slice(1)) el.dispatchEvent(ev('pointermove', p, 1));
  el.dispatchEvent(ev('pointerup', points[points.length - 1], 0));
  return points.length;
};
window.__sceneInfo = () => {
  const s = window.__canvasHandle?.getScene();
  if (!s) return null;
  return { count: s.elements.length, types: s.elements.map(e => e.type), handDrawn: s.appState?.handDrawn, paper: s.appState?.viewBackgroundColor };
};
`;

try {
  await browser.goto(URL, { waitMs: 2500 });
  await browser.waitFor(`!!document.querySelector('#canvas-entry')`);

  // 1) 打开画板
  await browser.click("#canvas-entry");
  await browser.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(700);
  await browser.eval(DRAW_HELPER);
  const before = await browser.eval(`window.__sceneInfo()`);
  console.log("scene before:", JSON.stringify(before));
  await browser.screenshot("docs/spike-canvas/_board-empty.png");

  const r = await browser.rect('[aria-label="手绘画板"]');
  const cx = r.x, cy = r.y;

  // 2) 自由笔迹
  await browser.click("#tool-pen");
  await sleep(150);
  const stroke = [];
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    stroke.push([cx - 300 + t * 430, cy - 90 + Math.sin(t * Math.PI * 2) * 44]);
  }
  await browser.eval(`window.__draw(${JSON.stringify(stroke)})`);
  await sleep(250);
  console.log("after pen:", JSON.stringify(await browser.eval(`window.__sceneInfo()`)));

  // 3) 矩形
  await browser.click("#tool-rectangle");
  await sleep(120);
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 300, cy + 10], [cx - 240, cy + 40], [cx - 150, cy + 120],
  ])})`);
  await sleep(200);

  // 4) 箭头
  await browser.click("#tool-arrow");
  await sleep(120);
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 60, cy + 80], [cx + 40, cy + 30], [cx + 150, cy - 20],
  ])})`);
  await sleep(200);

  // 5) 文字
  await browser.click("#tool-text");
  await sleep(120);
  await browser.eval(`window.__draw(${JSON.stringify([[cx + 20, cy + 150]])})`);
  await sleep(500);
  const focus = await browser.eval(`document.activeElement?.tagName ?? 'none'`);
  console.log("text editor focus:", focus);
  await browser.send("Input.insertText", { text: "画板文字" });
  await sleep(300);
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);

  const drawn = await browser.eval(`window.__sceneInfo()`);
  console.log("scene drawn:", JSON.stringify(drawn));
  await browser.screenshot("docs/spike-canvas/_board-drawn.png");

  // 6) 保存
  await browser.click("#canvas-save");
  await browser.waitFor(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(900);
  console.log("panel closed");

  // 7) Memos API 验证
  const m = await memo();
  const canvases = (m.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
  console.log("memo attachments:", JSON.stringify((m.attachments ?? []).map((a) => ({ f: a.filename, size: a.size, memo: a.memo }))));
  if (!canvases.length) throw new Error("memo 上没有 .canvas.png 附件");
  const att = canvases[canvases.length - 1];
  const dl = await fetch(`${BASE}/file/attachments/${att.name.split("/").pop()}`, { headers: { Authorization: `Bearer ${PAT}` } });
  const buf = Buffer.from(await dl.arrayBuffer());
  console.log("attachment bytes:", buf.length, "type:", att.type, "scene keyword:", buf.toString("latin1").includes("memos-canvas"));

  // 8) 重开,确认场景读回
  await browser.click("#canvas-entry");
  await browser.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(1200);
  await browser.eval(DRAW_HELPER);
  const reopened = await browser.eval(`window.__sceneInfo()`);
  console.log("scene reopened:", JSON.stringify(reopened));
  await browser.screenshot("docs/spike-canvas/_board-reopened.png");

  const same = JSON.stringify(drawn?.types) === JSON.stringify(reopened?.types);
  console.log("round-trip types equal:", same);

  console.log("console errors:", errors.length ? errors.slice(0, 6) : "none");
} finally {
  await browser.close();
}
