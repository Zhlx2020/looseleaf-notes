// 零 HTML 编辑器验收:选区包裹、表格骨架、代码块、撤销栈、中文/emoji。
import { launch, sleep } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 2000 });
try {
  await browser.goto("http://localhost:3003/note/new", { waitMs: 3000 });

  // 输入一段文字
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '选中这段文字来高亮它');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(0, 4);
  })()`);

  // 点「高亮」按钮
  await browser.click(`button[aria-label="高亮"]`);
  await sleep(300);
  const afterHighlight = await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd };
  })()`);
  console.log("AFTER_HIGHLIGHT", JSON.stringify(afterHighlight));

  // Ctrl+Z 撤销
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "z", code: "KeyZ", modifiers: 2 });
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", modifiers: 2 });
  await sleep(300);
  const afterUndo = await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta.value };
  })()`);
  console.log("AFTER_UNDO", JSON.stringify(afterUndo));

  // 表格骨架
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(0, 0);
  })()`);
  await browser.click(`button[aria-label="表格"]`);
  await sleep(300);
  const afterTable = await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta.value, selStart: ta.selectionStart };
  })()`);
  console.log("AFTER_TABLE", JSON.stringify(afterTable));

  // 代码块
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(0, 0);
  })()`);
  await browser.click(`button[aria-label="代码块"]`);
  await sleep(300);
  const afterCode = await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta.value, selStart: ta.selectionStart };
  })()`);
  console.log("AFTER_CODE", JSON.stringify(afterCode));

  // 工具栏按钮清单
  const toolbar = await browser.eval(`(() => {
    return [...document.querySelectorAll('.ll-editor-desk button')].map(b => b.getAttribute('aria-label')).filter(Boolean);
  })()`);
  console.log("TOOLBAR", JSON.stringify(toolbar));

  await browser.screenshot("docs/spike-polish/editor-toolbar.png");
  console.log("shot ok");
} finally {
  await browser.close();
}
