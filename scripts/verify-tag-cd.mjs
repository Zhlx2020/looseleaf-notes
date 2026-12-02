// 编辑器 # 标签补全自验 + tag-complete 纯函数自验。
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3004";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 900 });
try {
  await c.goto(`${BASE}/note/new`, { waitMs: 2000 });
  // 候选标签来自 /api/tags(工作/生活/随手记/工作 等),输入「#工」应弹「工作」
  const tags = await c.eval(`fetch("/api/tags").then(r=>r.json()).then(d=>d.tags.map(t=>t.tag))`);
  console.log("候选标签:", JSON.stringify(tags));

  await c.eval(`(() => {
    const ta = document.querySelector("textarea");
    ta.focus();
    document.execCommand("insertText", false, "今天的事 #工");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await sleep(500);
  const suggest = await c.eval(`(() => {
    const box = document.querySelector('[role="listbox"]');
    return box ? box.textContent : null;
  })()`);
  ok("输入 #工 弹补全", !!suggest && suggest.includes("工作"), suggest ?? "no listbox");

  // 点候选,验证替换
  await c.eval(`(() => {
    const opt = document.querySelector('[role="listbox"] [role="option"]');
    opt?.click();
  })()`);
  await sleep(400);
  const content = await c.eval(`document.querySelector("textarea").value`);
  ok("点候选替换为完整标签", content.includes("#工作"), JSON.stringify(content));

  // 清理:这篇是自动保存进 Memos 的,删掉
  const list = await fetch(`${BASE}/api/memos?view=all`).then((r) => r.json());
  const draft = list.notes.find((n) => n.content.includes("今天的事 #工作"));
  if (draft) {
    await fetch(`${BASE}/api/memos/${draft.id}`, { method: "DELETE" });
    console.log("cleaned draft", draft.id);
  }
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
