// Phase 51 验收准备 —— 建临时账号 + 一条带 H2/H3 的测试笔记。
// 状态写到系统临时目录(phase51-state.json),给各 verify 脚本用。
// 清理脚本:scripts/phase51-cleanup.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const BASE = process.env.APP_BASE ?? "http://localhost:3000";
const stamp = Date.now().toString(36);
const username = `p51t${stamp}`;
const password = "p51test-password";

export const STATE_PATH = join(tmpdir(), "phase51-state.json");

async function main() {
  // 1) 注册(走真实注册端点;后端硬编码 role=USER)
  const signUp = await fetch(`${BASE}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const signUpText = await signUp.text();
  if (!signUp.ok) throw new Error(`注册失败 ${signUp.status}: ${signUpText}`);
  const cookie = (signUp.headers.getSetCookie?.() ?? [])
    .map((c) => c.split(";")[0])
    .find((c) => c.startsWith("ll_session="));
  if (!cookie) throw new Error("注册成功但没有拿到 session cookie");

  // 2) 建一条带 H2 / H3 的笔记(测标题悬停用)
  const content = [
    "# Phase 51 验证笔记",
    "",
    "这是临时测试笔记,验收完会删掉。",
    "",
    "## 二级标题",
    "",
    "二级标题下面的一段正文。",
    "",
    "### 三级标题",
    "",
    "三级标题下面的一段正文。",
  ].join("\n");

  const created = await fetch(`${BASE}/api/memos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ content }),
  });
  const createdText = await created.text();
  if (!created.ok) throw new Error(`建笔记失败 ${created.status}: ${createdText}`);
  const note = JSON.parse(createdText).note;

  const state = { base: BASE, username, password, cookie, noteId: note.id };
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
  console.log(JSON.stringify({ ...state, cookie: `${cookie.slice(0, 24)}…`, statePath: STATE_PATH }, null, 2));
}

main().catch((e) => {
  console.error("setup 失败:", e.message);
  process.exit(1);
});
