// README 用：带登录态补拍编辑器截图。
// 用法：node scripts/shot-readme-editor.mjs [base] [username] [password]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const USER = process.argv[3] ?? "qoder";
const PASS = process.argv[4] ?? "";

if (!PASS) {
  console.error("缺少密码：node scripts/shot-readme-editor.mjs [base] [username] [password]");
  process.exit(1);
}

const c = await launch({ width: 1440, height: 900, port: 9399 });

try {
  await c.goto(`${BASE}/signin`, { waitMs: 2000 });
  await c.eval(`
    (() => {
      const u = document.querySelector('input[name="username"], input[type="text"]');
      const p = document.querySelector('input[name="password"], input[type="password"]');
      if (!u || !p) throw new Error("登录表单字段缺失");
      const su = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      su.call(u, ${JSON.stringify(USER)}); u.dispatchEvent(new Event("input", { bubbles: true }));
      su.call(p, ${JSON.stringify(PASS)}); p.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()
  `);
  const btn = await c.eval(`(() => {
    const b = [...document.querySelectorAll("button")].find((x) => /登录|登入|sign in/i.test(x.textContent));
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!btn) throw new Error("找不到登录按钮");
  await c.clickAt(btn.x, btn.y);
  await sleep(2500);

  // 打开编辑器（示例预填）
  await c.goto(`${BASE}/note/new?sample=1`, { waitMs: 3500 });
  await sleep(2000);
  await c.eval(`(() => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s); return true; })()`);
  await c.screenshot("screenshots/editor.png");
  console.log("editor screenshot saved");
} finally {
  await c.close();
}
