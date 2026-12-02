// Phase 40 管理员路径验证:用 PAT 构造合法会话 cookie(guard 会向 Memos 校验 token),
// 检查 v2 侧栏的 ⋯ / 新分册 / 重命名 / 删除对话框是否完整移植。只开不提交,不改数据。
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3045";

function readEnv() {
  const out = {};
  for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith("#") || !s.includes("=")) continue;
    const i = s.indexOf("=");
    out[s.slice(0, i).trim()] = s.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = readEnv();
const MEMOS = (env.MEMOS_BASE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
if (!PAT) throw new Error("缺少 MEMOS_PAT");

const me = await fetch(`${MEMOS}/api/auth/me`, { headers: { Authorization: `Bearer ${PAT}` } });
if (!me.ok) throw new Error(`无法读取 PAT 账号: ${me.status}`);
const { user } = await me.json();
const session = {
  token: PAT,
  user: {
    name: user.name,
    username: user.username,
    displayName: user.displayName || user.username,
    avatarUrl: user.avatarUrl ?? "",
    role: user.role ?? "USER",
  },
  expiresAt: Date.now() + 3600_000,
};
const cookie = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");

const c = await launch({ width: 1440, height: 1000, port: 9452 });
const result = { role: session.user.role };
const errors = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push((p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
});
c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"));

try {
  await c.send("Network.enable");
  await c.send("Network.setCookie", { name: "ll_session", value: cookie, url: `${BASE}/`, path: "/" });
  await c.goto(`${BASE}/`, { waitMs: 3500 });
  await c.waitFor(`document.querySelectorAll('[data-sidebar="menu-action"]').length > 0`, { timeout: 25000 });
  await sleep(800);

  result.actionCount = await c.eval(`document.querySelectorAll('[data-sidebar="menu-action"]').length`);
  result.hasNewBook = await c.eval(`[...document.querySelectorAll('[data-sidebar="menu-button"]')].some((b) => b.textContent.includes('新分册'))`);

  // ⋯ → 菜单 → 重命名对话框 → 取消 → 焦点归还
  await c.eval(`document.querySelector('[data-sidebar="menu-action"]')?.click()`);
  await sleep(500);
  result.menuOpen = await c.eval(`!!document.querySelector('[role="menu"]')`);
  result.menuItems = await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim())`);
  await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.includes('重命名'))?.click()`);
  await sleep(600);
  result.renameDialog = await c.eval(`document.querySelector('[role="dialog"]')?.getAttribute('aria-label') ?? null`);
  result.renamePrefilled = await c.eval(`document.querySelector('[role="dialog"] input')?.value ?? null`);
  await c.eval(`[...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === '取消')?.click()`);
  await sleep(600);
  result.dialogClosed = await c.eval(`!document.querySelector('[role="dialog"]')`);
  result.focusReturnedToAction = await c.eval(`(document.activeElement?.getAttribute('aria-label') ?? '').startsWith('管理分册')`);

  // 删除对话框:打开 → 默认聚焦取消 → Esc 关闭,不提交
  await c.eval(`document.querySelector('[data-sidebar="menu-action"]')?.click()`);
  await sleep(400);
  await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.includes('删除'))?.click()`);
  await sleep(600);
  result.deleteDialog = await c.eval(`document.querySelector('[role="dialog"]')?.getAttribute('aria-label') ?? null`);
  result.deleteFocusIsCancel = await c.eval(`document.activeElement?.textContent?.trim() === '取消'`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(600);
  result.deleteDialogClosed = await c.eval(`!document.querySelector('[role="dialog"]')`);

  // + 新分册:打开输入框,不输入,Esc 取消
  await c.eval(`[...document.querySelectorAll('[data-sidebar="menu-button"]')].find((b) => b.textContent.includes('新分册'))?.click()`);
  await sleep(500);
  result.newBookInput = await c.eval(`!!document.querySelector('input[aria-label="新分册名"]')`);
  await c.eval(`document.querySelector('input[aria-label="新分册名"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(500);
  result.newBookClosed = await c.eval(`!document.querySelector('input[aria-label="新分册名"]')`);

  // 选中态:点第一个分册,data-active 落在新行上(官方 mark)
  const firstBook = await c.eval(`(() => {
    const skip = /^(全部|散页|归档|新分册)/;
    const b = [...document.querySelectorAll('[data-sidebar="menu-button"]')].find((el) => !skip.test(el.textContent.trim()));
    return b ? b.textContent.trim() : null;
  })()`);
  if (firstBook) {
    await c.eval(`(() => {
      const b = [...document.querySelectorAll('[data-sidebar="menu-button"]')].find((el) => el.textContent.trim() === ${JSON.stringify(firstBook)});
      b?.click();
    })()`);
    await sleep(1800);
    result.selectedRow = await c.eval(`(() => {
      const b = [...document.querySelectorAll('[data-sidebar="menu-button"]')].find((el) => el.getAttribute('data-active') === 'true');
      return b ? { text: b.textContent.trim(), hasMark: !!b.querySelector('[data-slot="sidebar-menu-button-mark"]') } : null;
    })()`);
  }
} finally {
  await c.close();
}

console.log(JSON.stringify({ base: BASE, result, errors: errors.slice(0, 8) }, null, 2));
process.exit(0);
