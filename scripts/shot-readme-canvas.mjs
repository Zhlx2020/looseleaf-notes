// README 用：画板截图（登录 → 编辑器 → 画一笔 → 画几笔 → 截图）。
// 用法：node scripts/shot-readme-canvas.mjs [base] [username] [password] [noteId]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const USER = process.argv[3] ?? "qoder";
const PASS = process.argv[4] ?? "";
const NOTE = process.argv[5] ?? "gosb2t5UtamV3mR3MEKC2v";

if (!PASS) {
  console.error("缺少密码");
  process.exit(1);
}

const c = await launch({ width: 1440, height: 900, port: 9405 });

try {
  // 1. 登录
  await c.goto(`${BASE}/signin`, { waitMs: 2000 });
  await c.eval(`
    (() => {
      const u = document.querySelector('input[name="username"], input[type="text"]');
      const p = document.querySelector('input[name="password"], input[type="password"]');
      const su = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      su.call(u, ${JSON.stringify(USER)}); u.dispatchEvent(new Event("input", { bubbles: true }));
      su.call(p, ${JSON.stringify(PASS)}); p.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()
  `);
  const btn = await c.eval(`(() => { const b = [...document.querySelectorAll("button")].find(x => /登录|登入|sign in/i.test(x.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
  if (btn) await c.clickAt(btn.x, btn.y);
  await sleep(2500);

  // 2. 打开编辑器
  await c.goto(`${BASE}/note/new?edit=${NOTE}`, { waitMs: 3500 });
  await sleep(1500);

  // 3. 点「画一笔」
  const entry = await c.eval(`(() => { const e = document.querySelector('#editor-canvas-entry'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
  if (!entry) throw new Error("找不到画一笔入口");
  await c.clickAt(entry.x, entry.y);
  await sleep(2500);

  // 4. 在画布上画几笔（波浪线 + 圈）
  const box = await c.eval(`(() => { const cv = document.querySelector('[role="dialog"] canvas'); if (!cv) return null; const r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  if (!box) throw new Error("找不到画布 canvas");
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  // 波浪线
  const wave = [];
  for (let i = 0; i <= 30; i++) {
    const x = box.x + box.w * 0.2 + (box.w * 0.6 * i) / 30;
    const y = cy + Math.sin(i / 2.5) * 35;
    wave.push([x, y]);
  }
  await c.drag(wave, { stepDelay: 8 });

  // 圈
  const circle = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    circle.push([cx + Math.cos(a) * 70, cy - 90 + Math.sin(a) * 45]);
  }
  await c.drag(circle, { stepDelay: 8 });

  // 直线
  await c.drag([
    [box.x + box.w * 0.25, cy + 110],
    [box.x + box.w * 0.75, cy + 110],
  ], { stepDelay: 15 });

  await sleep(800);
  await c.eval(`(() => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s); return true; })()`);
  await c.screenshot("screenshots/canvas.jpg");
  console.log("canvas screenshot saved");
} finally {
  await c.close();
}
