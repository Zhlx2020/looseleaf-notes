// 验证归档视图的 ⋯ 菜单含「移至分册」(任务 1 附带项)。
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3008";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 1000 });
try {
  await c.goto(`${BASE}/?view=archive`, { waitMs: 2500 });
  const cardFound = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("归档"));
      return !!card;
    })()
  `);
  ok("归档视图有归档卡片", cardFound);

  const btnRect = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("归档"));
      const btn = card?.querySelector('button[aria-label="更多操作"]');
      if (!btn) return null;
      btn.scrollIntoView({ block: "center" });
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2 };
    })()
  `);
  if (!btnRect) throw new Error("找不到归档卡片 ⋯ 按钮");
  await c.clickAt(btnRect.x, btnRect.y);
  await sleep(400);

  const items = await c.eval(`
    (() => {
      const menu = document.querySelector('body > [role="menu"][aria-label="笔记操作"]');
      if (!menu) return null;
      return [...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent.trim());
    })()
  `);
  ok("归档菜单含「移至分册」", Array.isArray(items) && items.includes("移至分册"), JSON.stringify(items));
  ok("归档菜单含「取消归档」", Array.isArray(items) && items.includes("取消归档"), JSON.stringify(items));
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
