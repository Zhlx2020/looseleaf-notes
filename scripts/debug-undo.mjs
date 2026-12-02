// 细查撤销流程
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3004";
const c = await launch({ width: 1440, height: 900 });
try {
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });
  const target = await c.eval(`(() => {
    const card = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('可删的笔记'));
    const a = card?.querySelector("a[href^='/note/']");
    return a ? a.getAttribute('href') : null;
  })()`);
  const noteId = target.split("/").pop();
  console.log("target note:", noteId);

  await c.eval(`(() => {
    const card = [...document.querySelectorAll('article')].find((a) => a.textContent.includes('可删的笔记'));
    card.querySelector('button[aria-label="更多操作"]').click();
  })()`);
  await sleep(400);
  await c.eval(`(() => {
    [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === '删除').click();
  })()`);
  await sleep(500);
  await c.eval(`(() => {
    [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === '删除').click();
  })()`);
  await sleep(600);

  const info = await c.eval(`(() => {
    const host = document.querySelector('[role="status"]');
    if (!host) return 'no host';
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === '撤销');
    return btn ? 'btn exists' : 'no btn';
  })()`);
  console.log("toast:", info);

  const clicked = await c.eval(`(() => {
    const host = document.querySelector('[role="status"]');
    if (!host) return false;
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === '撤销');
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  console.log("clicked:", clicked);
  await sleep(1500);

  const st = await fetch(`${BASE}/api/memos/${noteId}`);
  console.log("original id GET:", st.status, "(404 expected — undo creates new id)");
  const list = await fetch(`${BASE}/api/memos?view=loose`).then((r) => r.json());
  const copy = list.notes.find((n) => n.content.includes("可删的笔记"));
  console.log("restored copy exists:", !!copy, copy?.id);
  if (copy) {
    await fetch(`${BASE}/api/memos/${copy.id}`, { method: "DELETE" });
    await fetch(`${BASE}/api/memos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "测试-可删的笔记 这条笔记用来验「删除严肃确认框」,确认后即删。" }),
    });
    console.log("cleanup done");
  }
} finally {
  await c.close();
}
