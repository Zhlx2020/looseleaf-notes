// 圈注回归：真实可见文本选区，断言原始 Markdown、投影和原生撤销。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P10A_BASE ?? "http://localhost:3009";
const before = process.argv.includes("--before");
const c = await launch({ width: 1440, height: 1000 });
const errors = [];
c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));

try {
  await c.goto(`${BASE}/note/new`, { waitMs: 2500 });
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.insertText", { text: "幽灵字为什么会显示：圈注这段中文，不应产生空白字符。" });
  await sleep(300);
  await c.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const start = ta.value.indexOf('圈注这段');
    ta.setSelectionRange(start, start + 4);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  })()`);
  await sleep(300);
  await c.screenshot(`docs/phase10a/shots/a1-circle-${before ? "before" : "after"}-selection.png`);
  await c.click('button[aria-label="圈注"]');
  await sleep(500);
  let savedNote;
  for (let i = 0; i < 30; i++) {
    const listed = await fetch(`${BASE}/api/memos?pageSize=20`).then(r => r.json());
    savedNote = listed.notes?.find(n => n.content.includes('幽灵字为什么会显示') && n.content.includes('<span data-annot="circle">圈注这段</span>'));
    if (savedNote) break;
    await sleep(200);
  }
  console.log("PERSISTED", JSON.stringify(savedNote?.content));

  const result = await c.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    ta.focus();
    const mirror = document.querySelector('.ll-editor-mirror');
    return {
      value: ta.value,
      expected: '幽灵字为什么会显示：圈注这段中文，不应产生空白字符。',
      selected: ta.value.slice(ta.selectionStart, ta.selectionEnd),
      mirrorText: mirror.textContent,
      unexpectedWhitespace: /[\\u200B-\\u200D\\u2060\\uFEFF]/.test(ta.value),
      segments: [...mirror.querySelectorAll('span')].map(el => ({
        style: el.className, text: el.textContent,
        widths: [...el.getClientRects()].map(r => r.width),
      })),
    };
  })()`);
  console.log("CIRCLE", JSON.stringify(result));
  await c.screenshot(`docs/phase10a/shots/a1-circle-${before ? "before" : "after"}.png`);
  if (!savedNote?.content?.includes('<span data-annot="circle">圈注这段</span>')) {
    throw new Error("圈注未写入保存源码");
  }
  if (result.value !== result.expected) throw new Error("可见文本被圈注修改");
  if (result.selected !== "圈注这段") throw new Error("圈注选区不正确");
  if (result.unexpectedWhitespace) throw new Error("出现零宽/幽灵空白字符");
  if (result.mirrorText !== result.value) throw new Error("overlay 与可见文本不一致");

  await c.click('button[aria-label="圈注"]');
  await sleep(500);
  const toggled = await c.eval(`document.querySelector('.ll-editor-mirror').textContent`);
  if (toggled !== result.expected) throw new Error("重复圈注解包后可见文本改变");
  let toggledNote;
  for (let i = 0; i < 30; i++) {
    toggledNote = await fetch(`${BASE}/api/memos/${savedNote.id}`).then(r => r.json());
    if (!toggledNote.note.content.includes("data-annot")) break;
    await sleep(200);
  }
  if (toggledNote.note.content.includes("data-annot")) throw new Error("重复圈注没有解包");

  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "z", code: "KeyZ", modifiers: 2 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", modifiers: 2 });
  await sleep(300);
  const undo = await c.eval(`document.querySelector('textarea').value`);
  if (undo !== result.expected) throw new Error(`原生撤销失败: ${undo}`);

  if (errors.length) throw new Error(errors.join("\n"));
  console.log("PASS 圈注无幽灵空白，选区正确，原生撤销可用");
} finally {
  await c.close();
}
