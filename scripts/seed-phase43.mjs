// Phase 43 验收种子:一张带横图 + 竖图(多图堆叠)的笔记。
// 直接写 Memos(BFF 写操作 Phase 17 起要登录态),PAT 只从 .env.local 读,不落日志。
// 用法:node scripts/seed-phase43.mjs
import { readFileSync, writeFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1)];
    }),
);

const MARK = "p43-img-size-" + Date.now().toString(36);

const content = `# Phase 43 图片尺寸验收 ${MARK}

改前照片窗为正文列全宽(660px),改后收敛到 max-w-[26rem](416px)居中。

![横图 1600×400](/p43-wide.svg)

![竖图 400×1200](/p43-tall.svg)

两图之间是正文,用来确认多图堆叠间距不变。`;

const res = await fetch(`${env.MEMOS_BASE_URL}/api/memos`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.MEMOS_PAT}` },
  body: JSON.stringify({ content, visibility: "PRIVATE" }),
});
const body = await res.json().catch(() => null);
if (!res.ok) {
  console.error("create failed", res.status, JSON.stringify(body));
  process.exit(1);
}
const id = (body.name ?? "").split("/").pop();
writeFileSync("scripts/seed-phase43-id.txt", id);
console.log(JSON.stringify({ mark: MARK, id }));