// Phase 6 功能自验:移至分册 / 置顶 / 归档 / 删除+撤销,通过 BFF API 验证状态变化。
// 用法: node scripts/verify-phase6.mjs   (用测试数据,不动真实笔记)
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3004";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 900 });
try {
  // 拿测试分册 id 与散页测试笔记 id
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  const target = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      if (!card) return null;
      const a = card.querySelector("a[href^='/note/']");
      return a ? a.getAttribute("href") : null;
    })()
  `);
  if (!target) throw new Error("找不到测试笔记");
  const noteId = target.split("/").pop();

  // --- 置顶 ---
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const pin = card?.querySelector('button[aria-label="置顶"]');
      if (!pin) throw new Error("找不到图钉");
      pin.click();
    })()
  `);
  await sleep(1200);
  let st = await fetch(`${BASE}/api/memos/${noteId}`).then((r) => r.json());
  ok("置顶 PATCH 生效", st.note?.pinned === true, `pinned=${st.note?.pinned}`);
  // 取消置顶
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      card?.querySelector('button[aria-label="取消置顶"]')?.click();
    })()
  `);
  await sleep(1200);
  st = await fetch(`${BASE}/api/memos/${noteId}`).then((r) => r.json());
  ok("取消置顶", st.note?.pinned === false);

  // --- 归档 ---
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const menuBtn = card?.querySelector('button[aria-label="更多操作"]');
      menuBtn?.click();
    })()
  `);
  await sleep(300);
  await c.eval(`
    (() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "归档");
      item?.click();
    })()
  `);
  await sleep(1200);
  st = await fetch(`${BASE}/api/memos/${noteId}`).then((r) => r.json());
  ok("归档 PATCH 生效", st.note?.state === "ARCHIVED", `state=${st.note?.state}`);
  // 取消归档
  await fetch(`${BASE}/api/memos/${noteId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: "NORMAL" }),
  });

  // --- 移至分册 ---
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  const bookId = await c.eval(`fetch("/api/spaces").then(r=>r.json()).then(d => d.spaces.find(s=>s.title.includes("工作"))?.name ?? null)`);
  if (!bookId) throw new Error("找不到测试分册");
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      card?.querySelector('button[aria-label="更多操作"]')?.click();
    })()
  `);
  await sleep(300);
  await c.eval(`
    (() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "移至分册");
      item?.click();
    })()
  `);
  await sleep(300);
  await c.eval(`
    (() => {
      const items = [...document.querySelectorAll('[role="menuitem"]')];
      const item = items.find((el) => el.textContent.trim() === "工作" || el.textContent.includes("测试-工作"));
      if (!item) throw new Error("分册菜单项缺失: " + items.map(i=>i.textContent).join(","));
      item.click();
    })()
  `);
  await sleep(1500);
  st = await fetch(`${BASE}/api/memos/${noteId}`).then((r) => r.json());
  ok("移至分册 PATCH 生效", st.note?.space === bookId, `space=${st.note?.space}`);
  // 移回散页
  await fetch(`${BASE}/api/memos/${noteId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ space: "" }),
  });

  // --- 删除 + 撤销 ---
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const menuBtn = card?.querySelector('button[aria-label="更多操作"]');
      menuBtn?.click();
    })()
  `);
  await sleep(300);
  await c.eval(`
    (() => {
      [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "删除")?.click();
    })()
  `);
  await sleep(400);
  await c.eval(`
    (() => {
      const btns = [...document.querySelectorAll('[role="dialog"] button')];
      btns.find((b) => b.textContent.trim() === "删除")?.click();
    })()
  `);
  await sleep(800);
  st = await fetch(`${BASE}/api/memos/${noteId}`);
  ok("删除生效", st.status === 404, `GET=${st.status}`);
  // 撤销 toast 在 5 秒内点撤销
  const undoInfo = await c.eval(`
    (() => {
      const host = document.querySelector('[role="status"][aria-live="polite"]');
      if (!host) return null;
      const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "撤销");
      return btn ? "found" : null;
    })()
  `);
  ok("撤销 toast 出现", undoInfo === "found");
  await c.eval(`
    (() => {
      const host = document.querySelector('[role="status"][aria-live="polite"]');
      [...host.querySelectorAll("button")].find((b) => b.textContent === "撤销")?.click();
    })()
  `);
  await sleep(1500);
  // 撤销 = 按原内容新建副本(Memos 的 DELETE 是物理删除,POST 只能新建,id 变)
  const listAfter = await fetch(`${BASE}/api/memos?view=loose`).then((r) => r.json());
  const restoredCopy = listAfter.notes.find((n) => n.content.includes("可删的笔记"));
  ok("撤销恢复笔记(新建副本)", !!restoredCopy, restoredCopy?.id ?? "not found");
  // 清掉副本,补回一条标准测试笔记,保持数据集稳定
  if (restoredCopy) {
    await fetch(`${BASE}/api/memos/${restoredCopy.id}`, { method: "DELETE" });
    await fetch(`${BASE}/api/memos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "测试-可删的笔记 这条笔记用来验「删除严肃确认框」,确认后即删。" }),
    });
  }
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
