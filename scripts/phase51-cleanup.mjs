// Phase 51 验收清理 —— 只删自己创建的临时数据:一条测试笔记 + 一个临时账号。
// 不碰任何既有笔记/账号(只按 phase51-state.json 里记的那两个 id 删)。
import { readFileSync } from "node:fs";
import { join } from "node:path";

const STATE_PATH = process.env.PHASE51_STATE ?? join(process.env.TEMP, "phase51-state.json");
const state = JSON.parse(readFileSync(STATE_PATH, "utf8"));

// 服务端 PAT(只在本地脚本里用,不打印)
const envText = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const env = {};
for (const line of envText.split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const base = (env.MEMOS_BASE_URL ?? "").replace(/\/+$/, "");
const pat = env.MEMOS_PAT;
if (!base || !pat) throw new Error(".env.local 里没有 MEMOS_BASE_URL / MEMOS_PAT");

const auth = { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" };

async function main() {
  const out = { noteId: state.noteId, username: state.username };

  // 1) 删测试笔记(连带它的画板/插图附件)
  const delNote = await fetch(`${base}/api/memos/${state.noteId}`, { method: "DELETE", headers: auth });
  out.noteDeleteStatus = delNote.status;
  out.noteDeleteBody = (await delNote.text()).slice(0, 200);

  // 2) 删临时账号(Memos 的用户删除端点;只有 host/admin 能删 —— 服务端 PAT 是 host)
  const delUser = await fetch(`${base}/api/users/${encodeURIComponent(state.username)}`, {
    method: "DELETE",
    headers: auth,
  });
  out.userDeleteStatus = delUser.status;
  out.userDeleteBody = (await delUser.text()).slice(0, 200);

  // 3) 复核:笔记查不到、账号查不到
  const note = await fetch(`${base}/api/memos/${state.noteId}`, { headers: auth });
  out.noteStillThere = note.ok;
  const user = await fetch(`${base}/api/users/${encodeURIComponent(state.username)}`, { headers: auth });
  out.userStillThere = user.ok;

  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error("清理失败:", e.message);
  process.exit(1);
});
