// Phase 15 端到端验收:表格网格编辑器 + 分册上下文「写一张」。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P15_BASE ?? "http://localhost:3020";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const api = async (path, init) => {
  const res = await fetch(`${BASE}${path}`, init);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
};

const c = await launch({ width: 1440, height: 1100 });
const errors = [];
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
);
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

const createdMemos = new Set();
let spaceId = null;

// 在页面里给受控 input/textarea 赋值并触发 React onChange。
const setValue = (selector, value) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`;
const clickText = (text) => `(() => {
  const btn = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === ${JSON.stringify(text)});
  if (!btn) return false;
  btn.click();
  return true;
})()`;

try {
  /* ---------- A. 表格网格编辑器 ---------- */
  await c.goto(`${BASE}/note/new`, { waitMs: 2500 });
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.insertText", { text: "表格验收:" });
  await sleep(150);

  await c.click('button[aria-label="表格"]');
  await c.waitFor(`!!document.querySelector('[role="dialog"][aria-label="插入表格"]')`);
  await sleep(250);
  await c.screenshot("docs/phase15/shots/table-grid-editor.png");

  // 回车跳格:焦点从表头第 1 列移到第 2 列
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(150);
  const focusedAfterEnter = await c.eval(`document.activeElement?.getAttribute('aria-label')`);
  ok("回车跳到下一格", focusedAfterEnter === "表头第 2 列", focusedAfterEnter);

  // 表头 + 两行正文
  const fill = [
    ['input[aria-label="表头第 1 列"]', "名称"],
    ['input[aria-label="表头第 2 列"]', "数量"],
    ['input[aria-label="表头第 3 列"]', "备注"],
    ['input[aria-label="第 2 行第 1 列"]', "苹果"],
    ['input[aria-label="第 2 行第 2 列"]', "12"],
    ['input[aria-label="第 2 行第 3 列"]', "ok"],
    ['input[aria-label="第 3 行第 1 列"]', "banana"],
    ['input[aria-label="第 3 行第 2 列"]', "3"],
    ['input[aria-label="第 3 行第 3 列"]', "长备注内容"],
  ];
  for (const [sel, value] of fill) {
    const applied = await c.eval(setValue(sel, value));
    if (!applied) throw new Error(`找不到单元格 ${sel}`);
  }

  // 加行 / 加列,再删掉一行 —— 覆盖增删交互
  await c.eval(clickText("+ 行"));
  await sleep(120);
  await c.eval(setValue('input[aria-label="第 4 行第 1 列"]', "樱桃"));
  await c.eval(setValue('input[aria-label="第 4 行第 2 列"]', "7"));
  await c.eval(setValue('input[aria-label="第 4 行第 3 列"]', "新增行"));
  await c.eval(clickText("+ 列"));
  await sleep(120);
  await c.eval(setValue('input[aria-label="表头第 4 列"]', "状态"));
  await c.eval(setValue('input[aria-label="第 2 行第 4 列"]', "在售"));
  await c.eval(setValue('input[aria-label="第 3 行第 4 列"]', "在售"));
  await c.eval(setValue('input[aria-label="第 4 行第 4 列"]', "在售"));
  await c.eval(clickText("+ 行"));
  await sleep(120);
  const delRow = await c.eval(`(() => {
    const btn = document.querySelector('[role="dialog"] button[aria-label="删除第 5 行"]');
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  ok("可加行/加列/删行", delRow);
  await sleep(150);
  await c.screenshot("docs/phase15/shots/table-grid-editor-filled.png");

  const applied = await c.eval(clickText("插入表格"));
  ok("弹层可确认写回", applied);
  await c.waitFor(`document.querySelector('textarea').value.includes('---')`, { timeout: 5000 });
  await sleep(600); // 等 300ms 预览防抖

  const tableState = await c.eval(`(() => {
    const raw = document.querySelector('textarea').value;
    const table = raw.slice(raw.indexOf('| 名称'), raw.indexOf('\\n\\n', raw.indexOf('| 名称')) > -1 ? raw.indexOf('\\n\\n', raw.indexOf('| 名称')) : raw.length);
    const cw = (s) => { let w=0; for (const ch of s) { const cp=ch.codePointAt(0); w += ((cp>=0x1100&&cp<=0x115f)||(cp>=0x2e80&&cp<=0xa4cf)||(cp>=0xac00&&cp<=0xd7a3)||(cp>=0xf900&&cp<=0xfaff)||(cp>=0xfe30&&cp<=0xfe4f)||(cp>=0xff00&&cp<=0xff60)||(cp>=0xffe0&&cp<=0xffe6)||(cp>=0x1f300&&cp<=0x1faff)) ? 2 : 1; } return w; };
    const lines = table.split('\\n').filter(Boolean);
    const widths = lines.map(l => { const cells=l.replace(/^\\|/,'').replace(/\\|$/,'').split('|'); return cells.map(cw); });
    const aligned = widths.every(row => row.length === widths[0].length && row.every((w,i)=>w===widths[0][i]));
    return {
      raw, lines, aligned,
      pipesAligned: aligned,
      renderedTable: !!document.querySelector('[data-preview] [data-slot="table"]'),
      headerText: document.querySelector('[data-preview] [data-slot="table"] th')?.textContent,
      rows: document.querySelectorAll('[data-preview] [data-slot="table"] tbody tr').length,
    };
  })()`);
  console.log("TABLE", JSON.stringify(tableState, null, 0));
  ok("生成列宽对齐 GFM", tableState.aligned && tableState.lines.length === 5, JSON.stringify(tableState.lines));
  ok("GFM 含新增列/行", tableState.raw.includes("状态") && tableState.raw.includes("樱桃"));
  ok("预览渲染为官方表格", tableState.renderedTable && tableState.headerText === "名称", `${tableState.headerText}/${tableState.rows}`);
  ok("表格前是独立段落", /表格验收:\n\n\|/.test(tableState.raw), JSON.stringify(tableState.raw.slice(0, 24)));
  await c.screenshot("docs/phase15/shots/table-aligned-gfm.png");

  // 光标落进表格 → 打开的是「编辑表格」,已回填
  const caret = tableState.raw.indexOf("名称") + 1;
  await c.eval(`(() => {
    const ta = document.querySelector('textarea');
    ta.focus();
    ta.setSelectionRange(${caret}, ${caret});
    ta.dispatchEvent(new Event('select', { bubbles: true }));
  })()`);
  await sleep(120);
  await c.click('button[aria-label="表格"]');
  await c.waitFor(`!!document.querySelector('[role="dialog"][aria-label="编辑表格"]')`);
  const prefill = await c.eval(`document.querySelector('input[aria-label="表头第 1 列"]')?.value`);
  ok("光标在表内打开编辑模式并回填", prefill === "名称", prefill);
  await c.eval(setValue('input[aria-label="表头第 1 列"]', "品名"));
  await c.eval(clickText("更新表格"));
  await sleep(400);
  const updated = await c.eval(`(() => {
    const raw = document.querySelector('textarea').value;
    const separators = raw.split('\\n').filter(l => /^\\|[\\s:|-]+\\|$/.test(l) && l.includes('-')).length;
    return { hasNew: raw.includes('品名'), hasOld: raw.includes('名称'), separators };
  })()`);
  ok("更新表格原地替换", updated.hasNew && !updated.hasOld && updated.separators === 1, JSON.stringify(updated));

  // 撤销仍可用(applyEdit 走原生插入)。用一段程序化写入的表格做基线,
  // 排除前面「插入 + 更新」两次命令被浏览器合并进同一撤销组的影响。
  await c.eval(setValue("textarea", "p15undo基线\n\n| 原名 | 值 |\n| --- | --- |\n| a | 1 |"));
  await sleep(400);
  const baseRaw = await c.eval(`document.querySelector('textarea').value`);
  const baseCaret = baseRaw.indexOf("原名") + 1;
  await c.eval(`(() => { const ta=document.querySelector('textarea'); ta.focus(); ta.setSelectionRange(${baseCaret}, ${baseCaret}); ta.dispatchEvent(new Event('select',{bubbles:true})); })()`);
  await c.click('button[aria-label="表格"]');
  await c.waitFor(`!!document.querySelector('[role="dialog"][aria-label="编辑表格"]')`);
  await c.eval(setValue('input[aria-label="表头第 1 列"]', "改名"));
  await c.eval(clickText("更新表格"));
  await sleep(300);
  const beforeUndo = await c.eval(`document.querySelector('textarea').value.includes('改名')`);
  await c.eval(`document.querySelector('textarea').focus()`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "z", code: "KeyZ", modifiers: 2, windowsVirtualKeyCode: 90, nativeVirtualKeyCode: 90 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", modifiers: 2, windowsVirtualKeyCode: 90, nativeVirtualKeyCode: 90 });
  await sleep(400);
  const afterUndo = await c.eval(`(() => { const raw=document.querySelector('textarea').value; return { hasOriginal: raw.includes('原名'), hasNew: raw.includes('改名'), length: raw.length }; })()`);
  ok("表格写回保留撤销栈 (Ctrl+Z)", beforeUndo && afterUndo.hasOriginal && !afterUndo.hasNew, JSON.stringify(afterUndo));

  /* ---------- B. 分册上下文「写一张」 ---------- */
  const stamp = Date.now().toString(36);
  const space = (await api("/api/spaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: `p15验收册${stamp.slice(-4)}` }),
  })).space;
  spaceId = space.name.replace(/^spaces\//, "");
  const seed = await api("/api/memos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: `p15分册种子 ${stamp}`, space: `spaces/${spaceId}` }),
  });
  createdMemos.add(seed.note.id);
  ok("种子笔记按分册创建(visibility=SPACE)", seed.note.space === `spaces/${spaceId}` && seed.note.visibility === "SPACE", `${seed.note.space}/${seed.note.visibility}`);

  await c.goto(`${BASE}/?view=${spaceId}`, { waitMs: 2500 });
  const card = await c.eval(`!!document.querySelector('a[aria-label="写一张新笔记"]')`);
  ok("分册视图有「写一张」入口", card);
  // 入口 href 依赖客户端 useSearchParams,等 hydrate 后的分册上下文到位再点。
  await c.waitFor(
    `document.querySelector('a[aria-label="写一张新笔记"]')?.getAttribute('href')?.includes('space=')`,
    { timeout: 15000 },
  );
  await c.click('a[aria-label="写一张新笔记"]');
  await c.waitFor(`location.pathname === '/note/new'`);
  await sleep(600);
  const href = await c.eval(`location.search`);
  ok("入口传递分册上下文", href.includes(`space=${encodeURIComponent(`spaces/${spaceId}`)}`), href);

  const marker = `p15落册验收 ${stamp}`;
  await c.eval(setValue("textarea", marker));
  await sleep(900); // 等自动保存创建(带 space)
  await c.click("#editor-save");
  await c.waitFor(`location.pathname === '/' && location.search.includes('view=${spaceId}')`, { timeout: 15000 });
  await sleep(1200);

  const listed = await c.eval(`(() => {
    const text = document.body.textContent || '';
    return { hasMarker: text.includes(${JSON.stringify(marker)}), header: document.querySelector('h2')?.textContent };
  })()`);
  ok("保存后回跳到该分册视图", true);
  ok("新笔记出现在该分册列表", listed.hasMarker, JSON.stringify(listed));
  await c.screenshot("docs/phase15/shots/book-write-save.png");

  const listing = await api(`/api/memos?view=${spaceId}&pageSize=20`);
  const saved = listing.notes.find((n) => n.content.includes(marker));
  if (saved) createdMemos.add(saved.id);
  ok("服务端属性正确(space + SPACE)", saved?.space === `spaces/${spaceId}` && saved?.visibility === "SPACE", JSON.stringify({ space: saved?.space, visibility: saved?.visibility }));

  const loose = await api(`/api/memos?view=loose&pageSize=50`);
  ok("没有误落散页", !loose.notes.some((n) => n.content.includes(marker)));

  ok("浏览器无运行错误", errors.length === 0, errors.join(" | "));
} catch (e) {
  ok("脚本执行完成", false, e.message);
} finally {
  for (const id of createdMemos) {
    await fetch(`${BASE}/api/memos/${id}`, { method: "DELETE" }).catch(() => {});
  }
  // 编辑器自动保存创建的临时笔记(不带 space,不在 createdMemos 里)
  for (const q of ["表格验收", "p15undo基线"]) {
    const list = await fetch(`${BASE}/api/memos?q=${encodeURIComponent(q)}&pageSize=20`)
      .then((r) => r.json())
      .catch(() => null);
    for (const n of list?.notes ?? []) {
      await fetch(`${BASE}/api/memos/${n.id}`, { method: "DELETE" }).catch(() => {});
    }
  }
  if (spaceId) await fetch(`${BASE}/api/spaces/${spaceId}`, { method: "DELETE" }).catch(() => {});
  await c.close();
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
if (results.some((r) => !r.pass)) process.exit(1);
