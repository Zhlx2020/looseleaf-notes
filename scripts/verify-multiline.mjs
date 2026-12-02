// 跨行选区 + 连续 5 次包裹。
import { launch, sleep } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 1800 });
try {
  await browser.goto("http://localhost:3003/note/new", { waitMs: 3000 });

  // 跨行选区(用 JSON.stringify 安全传换行)
  const text = "第一行\n第二行\n第三行";
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, ${JSON.stringify(text)});
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(3, 8); // 跨行
  })()`);
  await browser.click(`button[aria-label="下划线"]`);
  await sleep(300);
  const r3 = await browser.eval(`document.querySelector('textarea').value`);
  console.log("跨行选区:", JSON.stringify(r3));

  // 连续 5 次包裹(验证嵌套)
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, '连续包裹测试文字');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
    ta.setSelectionRange(0, 4);
  })()`);
  for (const btn of ["高亮","圈注","下划线","删除线","涂鸦"]) {
    await browser.click(`button[aria-label="${btn}"]`);
    await sleep(150);
  }
  const r4 = await browser.eval(`document.querySelector('textarea').value`);
  console.log("连续 5 次包裹:", JSON.stringify(r4));

  // toggle 语义:再点一次高亮应解包(如果选区仍在最外层)
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    ta.focus();
    // 选中整段已包裹文本,再点高亮应解包最外层
    ta.setSelectionRange(0, ta.value.length);
  })()`);
  await browser.click(`button[aria-label="高亮"]`);
  await sleep(200);
  const r5 = await browser.eval(`document.querySelector('textarea').value`);
  console.log("toggle 后:", JSON.stringify(r5));
} finally {
  await browser.close();
}
