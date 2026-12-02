// Phase 10a A2/A3/A4 端到端验收。真实 CDP 输入、图片 paste、画一笔。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P10A_BASE ?? "http://localhost:3009";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const c = await launch({ width: 1440, height: 1100 });
const errors = [];
c.on("Runtime.exceptionThrown", p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
c.on("Runtime.consoleAPICalled", p => {
  if (p.type === "error") errors.push(p.args.map(a => a.value ?? a.description).join(" "));
});
const createdIds = new Set();
async function latest(prefix) {
  const data = await fetch(`${BASE}/api/memos?pageSize=20`).then(r => r.json());
  return data.notes.find(n => n.content.includes(prefix));
}
try {
  // A2：语言菜单、ts 围栏、代码块段距。
  await c.goto(`${BASE}/note/new`, { waitMs: 2000 });
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.insertText", { text: "围栏前的段落。" });
  await sleep(200);
  await c.click('button[aria-label="代码块"]');
  await c.waitFor(`!!document.querySelector('[aria-label="选择代码语言"]')`);
  await c.screenshot("docs/phase10a/shots/a2-language-picker.png");
  await c.click('[aria-label="选择代码语言"] button');
  // 语言按钮按可见文本精确定位。
  if (await c.eval(`!!document.querySelector('[aria-label="选择代码语言"]')`)) {
    await c.eval(`(() => { [...document.querySelectorAll('[aria-label="选择代码语言"] button')].find(b => b.textContent.trim() === 'TypeScript').click(); })()`);
  }
  await sleep(200);
  await c.send("Input.insertText", { text: "const answer: number = 42;" });
  await sleep(200);
  await c.eval(`(() => { const t=document.querySelector('textarea');t.focus();t.setSelectionRange(t.value.length,t.value.length);t.dispatchEvent(new Event('select',{bubbles:true})); })()`);
  await c.send("Input.insertText", { text: "\n\n围栏后的段落。" });
  await sleep(700);
  const code = await c.eval(`(() => {
    const block = document.querySelector('[data-preview] [data-slot="code-block"]');
    const s = block ? getComputedStyle(block) : null;
    return {
      value: document.querySelector('textarea').value,
      language: block?.dataset.language,
      marginTop: s?.marginTop, marginBottom: s?.marginBottom,
      codeText: block?.textContent,
    };
  })()`);
  console.log("CODE_AFTER", JSON.stringify(code));
  ok("代码块插入 ts 围栏", code.value.includes("```ts\nconst answer: number = 42;\n```"), code.value);
  ok("代码块保留语言", code.language === "ts", code.language);
  ok("代码块上下间距 1.1em", parseFloat(code.marginTop) > 15 && code.marginTop === code.marginBottom, `${code.marginTop}/${code.marginBottom}`);
  await c.screenshot("docs/phase10a/shots/a2-code-spacing.png");

  // A3：真实剪贴板图片 → uploadNoteImage → 光标处插图。
  await c.goto(`${BASE}/note/new`, { waitMs: 2000 });
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.insertText", { text: "粘贴图片验收：" });
  await sleep(100);
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9l6XwAAAAASUVORK5CYII=";
  const paste = await c.eval(`(async () => {
    const bytes = Uint8Array.from(atob('${png}'), c => c.charCodeAt(0));
    const file = new File([bytes], 'p10a-paste.png', {type: 'image/png'});
    const dt = new DataTransfer();
    dt.items.add(file);
    const ta = document.querySelector('textarea');
    const event = new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true});
    const notPrevented = ta.dispatchEvent(event);
    return {notPrevented};
  })()`);
  await c.waitFor(`document.querySelector('textarea').value.includes('/file/attachments/')`, {timeout: 30000});
  await sleep(800);
  const pasted = await c.eval(`({value:document.querySelector('textarea').value, hasPolaroid:!!document.querySelector('[data-preview] [data-slot="polaroid"]'), error:document.querySelector('[role="alert"]')?.textContent})`);
  const pasteNote = await latest("粘贴图片验收");
  if (pasteNote) createdIds.add(pasteNote.id);
  ok("图片粘贴阻止默认行为", paste.notPrevented === false);
  ok("粘贴图片插入附件 Markdown", /!\[p10a-paste\.png\]\(\/file\/attachments\/[^)]+\)/.test(pasted.value), pasted.value);
  ok("粘贴图片成功保存", /!\[p10a-paste\.png\]/.test(pasteNote?.content ?? ""));
  ok("粘贴图片宝丽来预览", pasted.hasPolaroid);
  await c.screenshot("docs/phase10a/shots/a3-paste-image.png");

  // A4：工具栏入口，保存后拉回正文，详情页宝丽来可见。
  await c.goto(`${BASE}/note/new`, {waitMs: 2000});
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.insertText", {text: "画板入口验收：一笔进入正文。"});
  await sleep(200);
  await c.screenshot("docs/phase10a/shots/a4-canvas-toolbar.png");
  await c.click('#editor-canvas-entry');
  await c.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, {timeout: 30000});
  await sleep(600);
  const r = await c.rect('[aria-label="手绘画板"]');
  await c.drag(Array.from({length: 24}, (_,i) => [r.left + 150 + i*12, r.top + 150 + Math.sin(i/3)*35]));
  await sleep(300);
  await c.screenshot("docs/phase10a/shots/a4-canvas-open.png");
  await c.click('#canvas-save');
  await c.waitFor(`!document.querySelector('[aria-label="手绘画板"]')`, {timeout: 30000});
  await c.waitFor(`document.querySelector('textarea').value.includes('![画板](/file/attachments/')`, {timeout: 15000});
  await sleep(900);
  const canvasNote = await latest("画板入口验收");
  if (canvasNote) createdIds.add(canvasNote.id);
  ok("画板从编辑器打开并保存", !!canvasNote);
  ok("画板引用同步回编辑器", await c.eval(`document.querySelector('textarea').value.includes('![画板](/file/attachments/')`));
  ok("画板引用持久化", /!\[画板\]\(\/file\/attachments\//.test(canvasNote?.content ?? ""));
  await c.screenshot("docs/phase10a/shots/a4-canvas-in-editor.png");
  if (canvasNote) {
    await c.goto(`${BASE}/note/${canvasNote.id}`, {waitMs: 2500});
    const visible = await c.eval(`(() => {const i=document.querySelector('[data-slot="polaroid-image"] img');return !!i && i.complete && i.naturalWidth>0;})()`);
    ok("画板在正文渲染为宝丽来", visible);
    await c.screenshot("docs/phase10a/shots/a4-canvas-in-note.png");
  }
  ok("浏览器无运行错误", errors.length === 0, errors.join(" | "));
} finally {
  await c.close();
}
console.log(`\n${results.filter(r=>r.pass).length}/${results.length} passed`);
if (results.some(r=>!r.pass)) process.exit(1);
