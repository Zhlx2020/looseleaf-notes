// 安全加固测试(任务 7):
// 1) sanitize 往返:五态批注 × 行首/嵌套/跨空行,断言标签存活 + 内容不丢
// 2) data-annot 未知值:渲染端只认五态,未知值降级纯文本(annotate 插件不标 kind)
// 3) meta 坏 JSON 不崩页(decodeMeta try/catch)
// 用法: node scripts/verify-sanitize.mjs
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";

import { markdownSchema } from "../src/lib/markdown/schema.ts";
import { rehypeAnnotate } from "../src/lib/markdown/annotate.ts";
import { decodeMeta } from "../src/lib/memos/meta.ts";

let fail = 0;
const ok = (name, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
  if (!pass) fail++;
};

const pipeline = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, markdownSchema)
  .use(rehypeAnnotate, { seed: "test" });

function run(md) {
  return pipeline.runSync(pipeline.parse(md));
}

/** 遍历 hast,收集全部元素(标签 + 属性)与全部文本。 */
function inspect(tree) {
  const elements = [];
  let text = "";
  const walk = (node) => {
    if (!node) return;
    if (node.type === "text") {
      text += node.value ?? "";
      return;
    }
    if (node.type === "element") {
      elements.push({ tag: node.tagName, props: node.properties ?? {} });
      for (const c of node.children ?? []) walk(c);
    } else if (node.children) {
      for (const c of node.children) walk(c);
    }
  };
  walk(tree);
  return { elements, text };
}

// 批注内容里加个哨兵字,断言它在最终文本里存活
const S = "哨";

const cases = [
  { name: "高亮·行首", md: `<span data-annot="highlight">${S}高亮</span>`, kind: "highlight" },
  { name: "圈注·行内", md: `前置<span data-annot="circle">${S}圈</span>后置`, kind: "circle" },
  { name: "下划线·行内", md: `<span data-annot="underline">${S}线</span>`, kind: "underline" },
  { name: "涂鸦·行内", md: `<span data-annot="scribble">${S}涂</span>`, kind: "scribble" },
  { name: "删除线·<s>", md: `<s>${S}删</s>`, kind: "strike" },
  { name: "嵌套·五态之一", md: `<span data-annot="highlight">外${S}<span data-annot="circle">内</span>外2</span>`, kind: "highlight" },
  { name: "跨空行·高亮", md: `<span data-annot="highlight">${S}第一行\n\n第二行</span>`, kind: "highlight" },
];

for (const c of cases) {
  const { elements, text } = inspect(run(c.md));
  const hasEl = elements.some((e) => {
    if (c.kind === "strike") {
      return (e.tag === "s" || e.tag === "del") && e.props.dataAnnotKind === "strike";
    }
    return e.tag === "span" && e.props.dataAnnot === c.kind && e.props.dataAnnotKind === c.kind;
  });
  ok(`${c.name}:标签存活且标 kind`, hasEl);
  ok(`${c.name}:内容不丢`, text.includes(S), text);
}

// --- 未知 data-annot 值:降级,不标 kind ---
{
  const { elements, text } = inspect(run(`<span data-annot="bogus">${S}未知</span>`));
  const noKind = elements.every((e) => e.props.dataAnnotKind === undefined);
  ok("未知 annot 值不标批注 kind", noKind, JSON.stringify(elements.map((e) => e.props)));
  ok("未知 annot 值内容保留(降级纯文本)", text.includes(S));
}

// --- 事件属性 / style 被剥离 ---
{
  const { elements, text } = inspect(
    run(`<span data-annot="highlight" style="color:red" onclick="x()">${S}脏</span>`),
  );
  const target = elements.find((e) => e.tag === "span" && e.props.dataAnnot === "highlight");
  ok("style 属性被剥离", target && target.props.style === undefined, JSON.stringify(target?.props));
  ok("onclick 属性被剥离", target && target.props.onclick === undefined);
  ok("data-annot 仍存活", !!target);
  ok("内容存活", text.includes(S));
}

// --- meta 坏 JSON 不崩 ---
{
  const r1 = decodeMeta(`<!--ll:{bad json-->正文`);
  ok("meta 坏 JSON 不崩、正文保留", r1.body === `<!--ll:{bad json-->正文` && Object.keys(r1.meta).length === 0);
  const r2 = decodeMeta(`<!--ll:{"sticker":"idea"}-->正文`);
  ok("meta 好 JSON 解析", r2.meta.sticker === "idea" && r2.body === "正文");
  const r3 = decodeMeta("普通正文无 meta");
  ok("无 meta 原样返回", r3.body === "普通正文无 meta" && Object.keys(r3.meta).length === 0);
}

console.log(`\n${fail ? "FAIL" : "PASS"} (${fail} failures)`);
process.exit(fail ? 1 : 0);
