// 下载 memo 上的 .canvas.png,解析内嵌场景,打印元素清单。
import { readFileSync } from "node:fs";

const NOTE_ID = process.argv[2] ?? "nK5wAhcaY3z9B8gMGRMAXk";
const env = readFileSync("../app/.env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();

const memo = await (await fetch(`${BASE}/api/memos/${NOTE_ID}`, { headers: { Authorization: `Bearer ${PAT}` } })).json();
const canvases = (memo.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
if (!canvases.length) throw new Error("没有画板附件");
const att = canvases[canvases.length - 1];
const dl = await fetch(`${BASE}/file/attachments/${att.name.split("/").pop()}`, { headers: { Authorization: `Bearer ${PAT}` } });
const buf = Buffer.from(await dl.arrayBuffer());

const { readScenePng } = await import("@usememos/canvas");
const blob = new Blob([buf], { type: "image/png" });
const parsed = await readScenePng(blob);
if (!parsed.scene) {
  console.log("no scene:", parsed.reason);
  process.exit(1);
}
const s = parsed.scene;
console.log("scene version", s.version, "handDrawn", s.appState?.handDrawn, "paper", s.appState?.viewBackgroundColor);
console.log("elements:", s.elements.length);
for (const el of s.elements) {
  const extra = el.type === "text" ? JSON.stringify(el.text) : el.type === "freedraw" ? `points=${el.points?.length}` : "";
  console.log(`  ${el.type.padEnd(10)} ${el.strokeColor} w=${el.strokeWidth} ${extra}`);
}
