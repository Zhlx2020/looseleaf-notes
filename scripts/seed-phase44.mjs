// Phase 44 演示数据:官方 Bubble 气泡的对话渲染(复用 p41 的 ```chat 语法)。
// 用法:node scripts/seed-phase44.mjs [--clean]
import { readFileSync, writeFileSync } from "node:fs";

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const BASE = env.MEMOS_BASE_URL.replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
const HEADERS = { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" };
const TAG = "p44demo";

const NOTES = [
  `# 会议记录:控制台改版

把昨天那场对齐会的关键几句留在这里,免得散落在聊天窗口里。

\`\`\`chat
我: 今天试了新的控制台,信息密度高了不少。
Ta: 效果如何?
我: 手快了会误触,但看日志比原来顺。
Ta: 那就先留一周,再决定要不要全量。
\`\`\`

#会议 #对话 #${TAG}`,

  `\`\`\`chat
我: 只有一段对话的纸,标题应该自己长出来。
Ta: 那摘要呢?
我: 也不该露出围栏符号。
\`\`\`

#对话 #${TAG}`,

  `# 对话降级测试

\`\`\`chat
我: 正常一行
这是一行没有冒号的普通文字
我:
Ta: 空消息行会被跳过
\`\`\`

#对话 #${TAG}`,
];

async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

if (process.argv.includes("--clean")) {
  const list = await api("GET", "/api/memos?pageSize=200");
  let removed = 0;
  for (const memo of list.memos ?? []) {
    if (!memo.content.includes(TAG)) continue;
    await api("DELETE", `/api/memos/${memo.name.split("/").pop()}`);
    removed++;
  }
  console.log(`removed ${removed} p44 demo notes`);
} else {
  const created = [];
  for (const content of NOTES) {
    const memo = await api("POST", "/api/memos", { content, visibility: "PRIVATE" });
    created.push(memo);
  }
  console.log(created.map((m) => m.name.split("/").pop()).join("\n"));
  writeFileSync(
    "scripts/seed-phase44-ids.json",
    JSON.stringify(created.map((m) => ({ id: m.name.split("/").pop(), content: m.content })), null, 2),
    "utf8",
  );
}
