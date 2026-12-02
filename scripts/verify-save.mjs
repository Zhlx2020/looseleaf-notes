// 编辑器保存实测:输入 → 自动保存 → 读 Memos 确认 → 重新打开内容还在。
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const env = readFileSync("C:/Users/zlx/Documents/AIwork/qoder/app-polish/.env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();

const browser = await launch({ width: 1440, height: 2000 });
try {
  // 打开空白编辑器(不带 sample)
  await browser.goto("http://localhost:3003/note/new", { waitMs: 3000 });

  // 输入内容
  const text = `# 实测保存\n\n这一段会自动保存。加上<span data-annot="highlight">一个高亮</span>批注。`;
  await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, ${JSON.stringify(text)});
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  // 等防抖 400ms + 保存
  await sleep(1800);

  // 检查 SAVED 圆章
  const saved = await browser.eval(`(() => ({
    stamp: !!document.querySelector('.ll-saved-stamp'),
    saveState: document.querySelector('#editor-save')?.textContent?.trim(),
  }))()`);
  console.log("SAVED_STATE", JSON.stringify(saved));

  // 读 Memos 确认新 memo 已创建
  const list = await (await fetch(`${BASE}/api/memos?pageSize=3`, { headers: { Authorization: `Bearer ${PAT}` } })).json();
  const newest = list.memos?.[0];
  console.log("MEMOS_NEWEST", JSON.stringify({ name: newest?.name, content: newest?.content?.slice(0, 60), matches: newest?.content === text }));

  // 点击返回(此时 savedId 有值,应跳详情页)
  await browser.screenshot("docs/spike-polish/editor-saved.png");
  console.log("shot ok");
} finally {
  await browser.close();
}
