// Phase 6 交互截图:新分册行内输入、删除严肃确认框、详情页标签贴。
// 用法: node scripts/shot-phase6.mjs
import { launch, sleep } from "./cdp.mjs";

const OUT = "C:/Users/zlx/Documents/AIwork/qoder/app-phase6/docs/phase6/shots";
const BASE = "http://localhost:3004";

const c = await launch({ width: 1600, height: 1100 });
try {
  // 1) 新分册行内输入
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  await c.click("button:has(> :is(span, strong)):scope", { }).catch(() => {});
  // 直接点「+ 新分册」按钮
  await c.eval(`
    const btns = [...document.querySelectorAll("button")];
    const b = btns.find((el) => el.textContent.includes("新分册"));
    if (b) { b.click(); }
  `);
  await sleep(400);
  await c.eval(`
    const input = document.querySelector('input[aria-label="新分册名"]');
    if (input) {
      input.focus();
      document.execCommand("insertText", false, "测试-行程");
    }
  `);
  await sleep(400);
  await c.screenshot(`${OUT}/7-new-book-input.png`);
  console.log("shot 7 done");
  // 清掉输入(Escape),不真的建分册
  await c.eval(`
    (() => {
      const el = document.querySelector('input[aria-label="新分册名"]');
      if (el) el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    })()
  `);
  await sleep(300);

  // 2) 删除严肃确认框:hover 卡片 → 点 ⋯ → 点删除
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  // 「测试-可删的笔记」在散页里
  await c.eval(`
    const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
    if (!card) throw new Error("找不到测试卡片");
    card.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    const menuBtn = card.querySelector('button[aria-label="更多操作"]');
    if (!menuBtn) throw new Error("找不到 ⋯ 按钮");
    menuBtn.click();
  `);
  await sleep(400);
  await c.screenshot(`${OUT}/8-note-menu.png`);
  console.log("shot 8 done (menu open)");
  await c.eval(`
    const items = [...document.querySelectorAll('[role="menuitem"]')];
    const del = items.find((el) => el.textContent.trim() === "删除");
    if (!del) throw new Error("找不到删除项");
    del.click();
  `);
  await sleep(500);
  await c.screenshot(`${OUT}/9-delete-confirm.png`);
  console.log("shot 9 done (confirm dialog)");
  // 取消,别真删
  await c.eval(`
    const btns = [...document.querySelectorAll('[role="dialog"] button')];
    const cancel = btns.find((b) => b.textContent.trim() === "取消");
    if (cancel) cancel.click();
  `);
  await sleep(300);

  // 3) 详情页标签贴 + ⋯ 菜单(compact)
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  const noteHref = await c.eval(`
    const a = [...document.querySelectorAll("article a[href^='/note/']")]
      .find((el) => el.closest("article")?.textContent.includes("生活分册笔记"));
    a ? a.getAttribute("href") : null;
  `);
  if (!noteHref) throw new Error("找不到带标签的测试笔记");
  await c.goto(`${BASE}${noteHref}`, { waitMs: 2500 });
  await c.screenshot(`${OUT}/10-note-tags.png`);
  console.log("shot 10 done (note page)");
} finally {
  await c.close();
}
