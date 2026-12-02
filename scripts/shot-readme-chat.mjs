// README 用：气泡对话截图。
// 用法：node scripts/shot-readme-chat.mjs [base] [noteId]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const NOTE = process.argv[3] ?? "hJX2PF4gv3fzbVTroNeMTK";

const c = await launch({ width: 1440, height: 900, port: 9408 });

try {
  await c.goto(`${BASE}/note/${NOTE}`, { waitMs: 3500 });
  await sleep(1800);
  await c.eval(`(() => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s); return true; })()`);

  // 断言对话块确实渲染出来了
  const chat = await c.eval(`(() => ({ blocks: document.querySelectorAll('[data-slot="chat-block"]').length, messages: document.querySelectorAll('[data-slot="message"]').length }))()`);
  if (!chat.blocks) throw new Error("对话块未渲染");
  console.log("chat blocks:", chat.blocks, "messages:", chat.messages);

  await c.screenshot("screenshots/chat.jpg");
  console.log("chat screenshot saved");
} finally {
  await c.close();
}
