// 任务 3 端到端验证:画板保存后,画板图自动插入正文(真实鼠标路径画 → 保存)。
// 流程:建测试笔记 → 打开详情页 → 画一笔 → 存到笔记 → Memos API 断言正文含图片引用。
// 用法: node scripts/verify-canvas-insert.mjs (需 dev server 3008,Memos 8081)
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE_DEV = "http://localhost:3008";

// 读 env(与 seed 脚本一致:app-phase8 没有 .env.local 则用 app 的)
let envRoot = process.cwd();
const fs = await import("node:fs");
const path = await import("node:path");
let envFile = path.join(envRoot, ".env.local");
if (!fs.existsSync(envFile)) envFile = "C:/Users/zlx/Documents/AIwork/qoder/app/.env.local";
const env = readFileSync(envFile, "utf8");
const MEMOS = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();

const memoApi = async (path_, opts = {}) => {
  const res = await fetch(`${MEMOS}${path_}`, {
    headers: { Authorization: `Bearer ${PAT}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    ...opts,
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
};

let noteId = null;
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const DRAW_HELPER = `
window.__draw = (points) => {
  const el = document.querySelector('[aria-label="手绘画板"]');
  const rect = el.getBoundingClientRect();
  const ev = (type, p, buttons) => new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 7, pointerType: "mouse", isPrimary: true,
    button: 0, buttons,
    clientX: p[0], clientY: p[1],
    pressure: buttons ? 0.5 : 0, width: 1, height: 1,
  });
  el.dispatchEvent(ev('pointerdown', points[0], 1));
  for (const p of points.slice(1)) el.dispatchEvent(ev('pointermove', p, 1));
  el.dispatchEvent(ev('pointerup', points[points.length - 1], 0));
  return points.length;
};
`;

const c = await launch({ width: 1440, height: 1000 });
try {
  // 建测试笔记
  const created = await memoApi("/api/memos", {
    method: "POST",
    body: JSON.stringify({ content: "# 测试-画板插入\n这是一条用来验画板保存后插入正文的笔记。" }),
  });
  noteId = created.json?.name?.split("/").pop();
  ok("建测试笔记", !!noteId, noteId);

  // 打开详情页
  await c.goto(`${BASE_DEV}/note/${noteId}`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('#canvas-entry')`);

  // 打开画板
  await c.click("#canvas-entry");
  await c.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(700);
  await c.eval(DRAW_HELPER);

  // 画一笔
  const r = await c.rect('[aria-label="手绘画板"]');
  const cx = r.x, cy = r.y;
  const stroke = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    stroke.push([cx - 200 + t * 380, cy - 60 + Math.sin(t * Math.PI * 2) * 40]);
  }
  await c.eval(`window.__draw(${JSON.stringify(stroke)})`);
  await sleep(300);

  // 保存
  await c.click("#canvas-save");
  await c.waitFor(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(1000);

  // 断言正文含画板引用
  const m = await memoApi(`/api/memos/${noteId}`);
  const content = m.json?.content ?? "";
  const hasRef = /!\[画板\]\(\/file\/attachments\/[^)]+\)/.test(content);
  ok("画板保存后正文含图片引用", hasRef, content.slice(-140));

  // 附件数
  const canvases = (m.json?.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
  ok("画板附件存在", canvases.length >= 1, `canvas附件=${canvases.length}`);

  await c.screenshot("docs/phase8/shots/5-canvas-inserted.png");

  // 回滚:删测试笔记
  const del = await memoApi(`/api/memos/${noteId}`, { method: "DELETE" });
  ok("清理测试笔记", del.status === 200, `status=${del.status}`);
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
