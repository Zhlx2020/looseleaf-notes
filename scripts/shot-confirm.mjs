// 重截删除确认框:短视口让对话框完整居中。
import { launch, sleep } from "./cdp.mjs";

const OUT = "C:/Users/zlx/Documents/AIwork/qoder/app-phase6/docs/phase6/shots";
const BASE = "http://localhost:3004";

const c = await launch({ width: 1440, height: 800 });
try {
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      if (!card) throw new Error("找不到测试卡片");
      const menuBtn = card.querySelector('button[aria-label="更多操作"]');
      if (!menuBtn) throw new Error("找不到 ⋯ 按钮");
      menuBtn.click();
    })()
  `);
  await sleep(400);
  await c.eval(`
    (() => {
      const items = [...document.querySelectorAll('[role="menuitem"]')];
      const del = items.find((el) => el.textContent.trim() === "删除");
      if (!del) throw new Error("找不到删除项");
      del.click();
    })()
  `);
  await sleep(500);
  await c.screenshot(`${OUT}/9-delete-confirm.png`);
  console.log("done");
  // 取消
  await c.eval(`
    (() => {
      const btns = [...document.querySelectorAll('[role="dialog"] button')];
      const cancel = btns.find((b) => b.textContent.trim() === "取消");
      if (cancel) cancel.click();
    })()
  `);
  await sleep(300);
} finally {
  await c.close();
}
