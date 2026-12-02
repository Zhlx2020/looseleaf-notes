// 只删除 Phase 10a 自动验收创建的笔记，不动用户数据。
const BASE = process.env.P10A_BASE ?? "http://localhost:3009";
const response = await fetch(`${BASE}/api/memos?pageSize=100`);
if (!response.ok) throw new Error(`list failed: ${response.status}`);
const { notes } = await response.json();
const patterns = [
  "幽灵字为什么会显示",
  "围栏前的段落",
  "粘贴图片验收",
  "画板入口验收",
];
const targets = notes.filter(n => patterns.some(p => n.content.includes(p)) || ["插图笔记", "画板笔记"].includes(n.content));
for (const note of targets) {
  const res = await fetch(`${BASE}/api/memos/${note.id}`, {method: "DELETE"});
  if (!res.ok) throw new Error(`delete ${note.id}: ${res.status}`);
  console.log("DELETED", note.id);
}
console.log(`CLEANED ${targets.length} test notes`);
