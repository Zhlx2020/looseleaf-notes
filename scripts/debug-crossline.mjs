import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownSchema } from "../src/lib/markdown/schema.ts";
import { rehypeAnnotate } from "../src/lib/markdown/annotate.ts";

const p = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, markdownSchema)
  .use(rehypeAnnotate, { seed: "t" });

for (const md of [
  '<span data-annot="highlight">A第一行\n\n第二行B</span>',
  '<span data-annot="highlight">A</span>\n\n<span data-annot="highlight">B</span>',
  '<s>A第一行\n\n第二行B</s>',
]) {
  console.log("\n=== MD ===");
  console.log(JSON.stringify(md));
  const tree = p.runSync(p.parse(md));
  const walk = (n, d = 0) => {
    const pad = " ".repeat(d);
    if (n.type === "element") {
      console.log(pad + n.tagName, JSON.stringify(n.properties ?? {}));
      for (const c of n.children ?? []) walk(c, d + 1);
    } else if (n.type === "text") {
      console.log(pad + "TEXT " + JSON.stringify(n.value));
    } else if (n.type === "html") {
      console.log(pad + "HTML " + JSON.stringify(n.value));
    } else {
      console.log(pad + n.type);
      for (const c of n.children ?? []) walk(c, d + 1);
    }
  };
  walk(tree);
}
