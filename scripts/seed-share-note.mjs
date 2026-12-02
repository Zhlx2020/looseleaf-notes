// 建一条带批注的 memo,用于验证分享图。输出 id 到 stdout 与 scripts/seed-share-id.txt
import { readFileSync, writeFileSync } from "node:fs";

const env = readFileSync("../app/.env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();

const content = `# 手绘风的排版笔记

记录一下这次的设计取舍:正文和标题都不做手绘,<span data-annot="highlight">手绘感全部来自批注层与纸面</span>。标题的手绘感靠装饰,不靠字体。

<span data-annot="underline">中文字体一律用系统字体栈</span>,行高不低于 1.7。<s>这一句是被划掉的旧方案</s>,留作记录。

- 纸永远是浅色,深色只作用在桌面
- <span data-annot="circle">批注是内联包裹</span>,不是绝对定位覆盖层
- 数字不手绘,日期 2026-11-30 要能扫读

最后一句留作<span data-annot="scribble">涂鸦测试</span>,看看笔迹会不会盖住相邻的字。`;

const res = await fetch(`${BASE}/api/memos`, {
  method: "POST",
  headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
  body: JSON.stringify({ content, visibility: "PRIVATE" }),
});
const memo = await res.json();
if (!res.ok) {
  console.error("create failed", res.status, memo);
  process.exit(1);
}
const id = memo.name.split("/").pop();
writeFileSync("scripts/seed-share-id.txt", id);
console.log(id);
