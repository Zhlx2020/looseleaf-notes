// Phase 20 验收种子:建一张带内联标签、超大图、批注与列表的笔记。
// 用法:BASE=http://localhost:3025 node scripts/seed-phase20.mjs
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3025";
const MARK = "p20-render-" + Date.now().toString(36);

const content = `# Phase 20 渲染验收 ${MARK}

这一段用来核对正文内联 #排版 与 #手绘笔记 的标签样式,它们应该和顶部标签行同款:蓝色下划线、可点筛选。

![竖版大图](/p20-tall.svg)

![横版大图](/p20-wide.svg)

- 无序列表第一项,带 <span data-annot="highlight">高亮</span>
- 无序列表第二项

1. 有序列表第一项
2. 有序列表第二项

正文 **加粗** 与 \`行内代码\`,还有一段引用:

> 引用一句话,看看分享图的引用形态。

---

结尾一行。`;

const res = await fetch(`${BASE}/api/memos`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ content }),
});
const body = await res.json().catch(() => null);
if (!res.ok) {
  console.error("create failed", res.status, JSON.stringify(body));
  process.exit(1);
}
const id = body.note?.id ?? body.id;
writeFileSync("scripts/seed-phase20-id.txt", id);
console.log(JSON.stringify({ mark: MARK, id }));
