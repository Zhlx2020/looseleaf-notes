// Phase 12: 编辑已有笔记 + skip-link + 两条画板引用链路的真实浏览器回归。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P12_BASE ?? "http://localhost:3012";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const c = await launch({ width: 1440, height: 1100, port: 9342 });
const errors = [];
const requests = [];
c.on("Runtime.exceptionThrown", p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
c.on("Runtime.consoleAPICalled", p => {
  if (p.type === "error") errors.push(p.args.map(a => a.value ?? a.description).join(" "));
});
await c.send("Network.enable");
c.on("Network.requestWillBeSent", p => {
  if (p.request.method === "PATCH" || p.request.method === "POST") {
    requests.push({ method: p.request.method, url: p.request.url, body: p.request.postData });
  }
});

async function api(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${options.method ?? "GET"} ${path}: ${res.status} ${data.error}`);
  return data;
}
async function drawStroke() {
  await c.waitFor(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(600);
  const r = await c.rect('[aria-label="手绘画板"]');
  await c.drag(Array.from({ length: 24 }, (_, i) => [
    r.left + 130 + i * 11,
    r.top + 130 + Math.sin(i / 3) * 32,
  ]));
  await sleep(300);
  await c.click("#canvas-save");
  await c.waitFor(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 }).catch(async (error) => {
    await c.screenshot("docs/phase12/shots/failure-canvas-save.png");
    console.error("画板保存未关闭", await c.eval(`({alert:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent), status:[...document.querySelectorAll('[role="status"]')].map(e=>e.textContent), disabled:document.querySelector('#canvas-save')?.disabled})`));
    throw error;
  });
}
async function loadedImage() {
  return c.eval(`(() => {
    const img = document.querySelector('[data-slot="polaroid-image"] img');
    if (!img) return { present: false, loaded: false };
    const load = img.complete ? Promise.resolve() : new Promise(resolve => {
      img.addEventListener('load', resolve, { once: true });
      img.addEventListener('error', resolve, { once: true });
    });
    return load.then(() => ({ present: true, loaded: img.naturalWidth > 0, width: img.naturalWidth, src: img.currentSrc }));
  })()`);
}

let noteId;
try {
  const stamp = Date.now();
  const original = `# Phase12 编辑验收 ${stamp}\n\n这是原来的正文，保留这句。\n\n<span data-annot="highlight">原稿已有高亮</span>`;
  const created = await api("/api/memos", { method: "POST", body: JSON.stringify({ content: original }) });
  noteId = created.note.id;
  ok("建立可辨识测试笔记", Boolean(noteId), noteId);

  await c.goto(`${BASE}/note/${noteId}`, { waitMs: 2200 });
  await c.waitFor(`!!document.querySelector('main#main')`);
  ok("详情页 skip-link 目标存在", await c.eval(`document.querySelector('main#main')?.tabIndex === -1`));

  // 真实键盘 Tab + Enter，而非直接调用 click()。
  await c.eval(`window.scrollTo(0, 0); document.activeElement?.blur()`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  ok("Tab 首站是跳到主内容", await c.eval(`document.activeElement?.getAttribute('href') === '#main'`));
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(200);
  ok("skip-link 聚焦 main", await c.eval(`document.activeElement === document.querySelector('main#main') && location.hash === '#main'`));
  await c.screenshot("docs/phase12/shots/5-skip-link-focus.png");

  await c.click('button[aria-label="更多操作"]');
  await c.waitFor(`[...document.querySelectorAll('[role="menuitem"]')].some(b => b.textContent.trim() === '编辑')`);
  await c.screenshot("docs/phase12/shots/1-detail-edit-entry.png");
  await c.eval(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.trim() === '编辑').click()`);
  await c.waitFor(`location.pathname === '/note/new' && new URLSearchParams(location.search).get('edit') === '${noteId}'`);
  await c.waitFor(`document.querySelector('textarea')?.value.includes('原稿已有高亮') && !document.querySelector('textarea')?.disabled`);
  await sleep(400);
  const initial = await c.eval(`({ value: document.querySelector('textarea').value, preview: document.querySelector('[data-preview]').textContent })`);
  ok("标题与正文回显", initial.value.includes(`Phase12 编辑验收 ${stamp}`) && initial.value.includes("这是原来的正文"));
  ok("已有批注标签遮蔽且预览有笔迹", !initial.value.includes("data-annot") && initial.preview.includes("原稿已有高亮") && await c.eval(`!!document.querySelector('[data-preview] [data-annotate="highlight"]')`));
  await c.screenshot("docs/phase12/shots/2-edit-existing-roundtrip.png");

  // 选中标题中「编辑验收」四字，真实点击圈注；再在末尾追加正文。
  await c.eval(`(() => { const t = document.querySelector('textarea'); const start = t.value.indexOf('编辑验收'); t.focus(); t.setSelectionRange(start, start + 4); t.dispatchEvent(new Event('select', {bubbles:true})); })()`);
  await c.click('button[aria-label="圈注"]');
  await c.eval(`(() => { const t = document.querySelector('textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
  await c.send("Input.insertText", { text: "\n\n编辑后新增：标题、正文与批注都可修改。" });
  ok("批注末尾输入不暴露闭标签", await c.eval(`!document.querySelector('textarea').value.includes('</span>') && document.querySelector('textarea').value.endsWith('编辑后新增：标题、正文与批注都可修改。')`));
  await c.screenshot("docs/phase12/shots/2b-edit-existing-modified.png");
  const patchStart = requests.length;
  await c.click("#editor-save");
  await c.waitFor(`location.pathname === '/note/${noteId}' && !document.querySelector('[role="menu"]') && !!document.querySelector('main#main')`, { timeout: 30000 }).catch(async error => {
    console.error("保存后导航现场", await c.eval(`({url:location.href, title:document.querySelector('h1')?.textContent, text:document.body.textContent.slice(0,1200), menu:!!document.querySelector('[role="menu"]')})`));
    throw error;
  });
  await c.waitFor(`document.querySelector('h1')?.textContent.includes('编辑验收') && document.body.textContent.includes('编辑后新增：标题、正文与批注都可修改。')`, { timeout: 30000 }).catch(async error => {
    await c.screenshot("docs/phase12/shots/failure-after-save.png");
    console.error("保存后详情未更新", await c.eval(`({url:location.href, title:document.querySelector('h1')?.textContent, text:document.body.textContent.slice(0,1200), menu:!!document.querySelector('[role="menu"]')})`));
    throw error;
  });
  await sleep(1000);
  const saved = await api(`/api/memos/${noteId}`);
  ok("保存后回同一详情页", c !== null && await c.eval(`location.pathname === '/note/${noteId}'`));
  ok("标题、正文、新圈注持久化", saved.note.content.includes(`<span data-annot="circle">编辑验收</span> ${stamp}`) && saved.note.content.includes("编辑后新增：标题、正文与批注都可修改。"));
  ok("原高亮未丢失", saved.note.content.includes('<span data-annot="highlight">原稿已有高亮</span>'));
  ok("新增正文位于末尾闭标签之后", /原稿已有高亮<\/span>\n\n编辑后新增：/.test(saved.note.content));
  ok("保存走 PATCH 同一 uid", requests.slice(patchStart).some(r => r.method === "PATCH" && r.url.endsWith(`/api/memos/${noteId}`)) && !requests.slice(patchStart).some(r => r.method === "POST" && new URL(r.url).pathname === "/api/memos"));
  await c.screenshot("docs/phase12/shots/3-detail-after-save.png");

  // 标题里的新圈注在详情页也必须真实渲染，不能只在编辑器可见。
  ok("保存后详情页显示标题圈注", await c.eval(`document.querySelector('h1 [data-annotate="circle"]')?.textContent === '编辑验收'`));

  // 编辑器内画板：真实拖动一笔，保存后图片必须真实加载。
  await c.goto(`${BASE}/note/new?edit=${noteId}`, { waitMs: 1500 });
  await c.waitFor(`document.querySelector('textarea')?.value.includes('原稿已有高亮') && !document.querySelector('textarea')?.disabled`);
  await c.click("#editor-canvas-entry");
  await drawStroke();
  await c.waitFor(`document.querySelector('textarea').value.includes('![画板](/file/attachments/')`, { timeout: 15000 });
  await sleep(800);
  ok("编辑器画板保存同步图片 Markdown", await c.eval(`document.querySelector('textarea').value.includes('![画板](/file/attachments/')`));
  let current = await api(`/api/memos/${noteId}`);
  ok("编辑器画板引用已持久化", /!\[画板\]\(\/file\/attachments\/[^)]+\)/.test(current.note.content));
  await c.goto(`${BASE}/note/${noteId}`, { waitMs: 2200 });
  let image = await loadedImage();
  await c.waitFor(`document.querySelector('[data-slot="polaroid-image"] img')?.naturalWidth > 0`);
  await sleep(500);
  image = await loadedImage();
  ok("编辑器画板图在详情真实加载", image.present && image.loaded, JSON.stringify(image));
  await c.screenshot("docs/phase12/shots/4-editor-canvas-reference-loaded.png");

  // 详情页独立画板同验，保存后重新载入页面确认引用和图像均可用。
  await c.click("#canvas-entry");
  await drawStroke();
  current = await api(`/api/memos/${noteId}`);
  const refs = [...current.note.content.matchAll(/!\[画板\]\(\/file\/attachments\/[^)]+\)/g)];
  ok("详情画板保存追加一次新引用", refs.length === 2, `引用数=${refs.length}`);
  await c.goto(`${BASE}/note/${noteId}`, { waitMs: 2200 });
  image = await loadedImage();
  ok("详情画板图重新进入后真实加载", image.present && image.loaded, JSON.stringify(image));
  await c.screenshot("docs/phase12/shots/4b-detail-canvas-reference-loaded.png");

  ok("浏览器无运行错误", errors.length === 0, errors.join(" | "));
} finally {
  await c.close();
  if (noteId) {
    await api(`/api/memos/${noteId}`, { method: "DELETE" }).catch(e => console.error(`清理失败 ${noteId}: ${e.message}`));
  }
}
console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed`);
if (results.some(r => !r.pass)) process.exit(1);
