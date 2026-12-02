// 验证 title.ts 的标题/摘要派生(brief 第 0 项自验样例)。
// 用法: npx tsx scripts/verify-title.mjs  (无 tsx 时用 node + 内联复制逻辑)
import { splitNote } from "../src/lib/memos/title.ts";

const cases = [
  {
    name: "批注跨行",
    input: "第一行<span data-annot=\"underline\">\n第二行 </span>第三行",
    expectTitle: "第一行",
    expectSummary: "第二行 第三行",
  },
  {
    name: "围栏笔记",
    input: "```ts\nconst a = 1\n```",
    expectTitle: "const a = 1",
  },
  {
    name: "围栏+文字",
    input: "```ts\nconst a = 1\n```\n说明文字",
  },
  {
    name: "纯标签行",
    input: "<span data-annot=\"highlight\">选中这段</span>文字来高亮",
  },
  {
    name: "空笔记",
    input: "   \n  ",
    expectTitle: "无标题",
  },
  {
    name: "heading 带标签",
    input: "# 标题<span data-annot=\"circle\">圈</span>\n正文",
    expectTitle: "标题圈",
  },
  {
    name: "meta 注释行",
    input: "<!--ll:{\"sticker\":\"idea\"}-->\n# 真标题\n正文",
    expectTitle: "真标题",
  },
];

let fail = 0;
for (const c of cases) {
  const r = splitNote(c.input);
  const ok = (!c.expectTitle || r.title === c.expectTitle) &&
             (!c.expectSummary || r.summary === c.expectSummary) &&
             !r.title.includes("```") && !r.title.includes("<") && !r.summary.includes("<");
  console.log(`${ok ? "PASS" : "FAIL"} [${c.name}] title=${JSON.stringify(r.title)} summary=${JSON.stringify(r.summary)}`);
  if (!ok) fail++;
}
process.exit(fail ? 1 : 0);
