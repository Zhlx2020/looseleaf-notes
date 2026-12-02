// Phase 8 验收:真实鼠标路径(CDP clickAt 真实坐标)+ 截图断言。
// 重点任务 1(⋯ 菜单裁切修复)+ 任务 2(分屏编辑器)+ 任务 6(手绘图钉)。
// 用法: node scripts/verify-phase8.mjs   (需 dev server 在 3008 跑,测试数据已 seed)
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3008";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 1000 });

// 真实坐标点击一个元素:拿到 rect 中心,走 Input.dispatchMouseEvent
async function clickElCenter(selector, c2 = c) {
  const r = await c2.rect(selector);
  if (!r) throw new Error(`找不到元素: ${selector}`);
  await c2.clickAt(r.x, r.y);
  return r;
}

try {
  /* ========== 任务 1:⋯ 菜单完整展开(删除项可见,真实鼠标路径) ========== */
  await c.goto(`${BASE}/?view=loose`, { waitMs: 2500 });

  // 找到「可删的笔记」卡片
  const cardFound = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      return !!card;
    })()
  `);
  ok("找到测试卡片(散页视图)", cardFound);

  // 用真实坐标点击 ⋯ 按钮
  await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const btn = card?.querySelector('button[aria-label="更多操作"]');
      if (btn) { btn.scrollIntoView({ block: "center" }); }
    })()
  `);
  await sleep(400);
  const menuBtnRect = await c.rect(`
    (() => {})`).catch(() => null);
  // 直接取按钮 rect
  const btnRect = await c.eval(`
    (() => {
      const card = [...document.querySelectorAll("article")].find((a) => a.textContent.includes("可删的笔记"));
      const btn = card?.querySelector('button[aria-label="更多操作"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2 };
    })()
  `);
  if (!btnRect) throw new Error("找不到 ⋯ 按钮");
  await c.clickAt(btnRect.x, btnRect.y);
  await sleep(400);

  // 断言菜单在 body 下、删除项可见
  const menuState = await c.eval(`
    (() => {
      const menu = document.querySelector('body > [role="menu"][aria-label="笔记操作"]');
      if (!menu) return { found: false };
      const items = [...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent.trim());
      const del = items.find((t) => t === "删除");
      const delEl = [...menu.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "删除");
      const dr = delEl?.getBoundingClientRect();
      const inViewport = dr ? (dr.top >= 0 && dr.bottom <= window.innerHeight && dr.left >= 0 && dr.right <= window.innerWidth) : false;
      return { found: true, items, delVisible: !!delEl, inViewport, rect: dr ? { top: dr.top, bottom: dr.bottom, left: dr.left, right: dr.right } : null };
    })()
  `);
  ok("菜单 portal 到 body", menuState.found === true);
  ok("菜单含「删除」项", menuState.delVisible === true, JSON.stringify(menuState.items));
  ok("「删除」项完整在视口内(未被裁切)", menuState.inViewport === true, JSON.stringify(menuState.rect));

  await c.screenshot("docs/phase8/shots/1-menu-full.png");

  // 点「删除」项(真实坐标),应弹出删除确认框
  const delRect = await c.eval(`
    (() => {
      const menu = document.querySelector('body > [role="menu"][aria-label="笔记操作"]');
      const delEl = [...menu.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "删除");
      if (!delEl) return null;
      const r = delEl.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2 };
    })()
  `);
  if (!delRect) throw new Error("找不到删除项");
  await c.clickAt(delRect.x, delRect.y);
  await sleep(400);
  const dialogShown = await c.eval(`
    (() => {
      const dlg = document.querySelector('[role="dialog"][aria-label="删除笔记"]');
      return !!dlg;
    })()
  `);
  ok("点删除项弹出确认框", dialogShown);
  await c.screenshot("docs/phase8/shots/2-delete-confirm.png");
  // 关掉确认框(Esc)
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  await sleep(300);

  /* ========== 任务 6:手绘图钉 ========== */
  await c.goto(`${BASE}/?view=all`, { waitMs: 2500 });
  const pinSvg = await c.eval(`
    (() => {
      const btn = document.querySelector('button[aria-label="置顶"], button[aria-label="取消置顶"]');
      if (!btn) return null;
      const svg = btn.querySelector("svg");
      const emoji = btn.textContent.includes("📌");
      return { hasSvg: !!svg, hasEmoji: emoji, label: btn.getAttribute("aria-label") };
    })()
  `);
  ok("图钉是 SVG 而非 emoji", pinSvg && pinSvg.hasSvg === true && pinSvg.hasEmoji === false, JSON.stringify(pinSvg));

  /* ========== 任务 2:编辑器分屏 + overlay 遮蔽 ========== */
  await c.goto(`${BASE}/note/new`, { waitMs: 2500 });

  // 工具栏按钮是 Looseleaf Button 组件(带 data-slot="button" + data-ink)
  const toolbarState = await c.eval(`
    (() => {
      const btns = [...document.querySelectorAll('.ll-editor-desk button[aria-label]')];
      const labels = btns.map((b) => b.getAttribute("aria-label"));
      const allInk = btns.filter((b) => b.hasAttribute("data-slot") || b.querySelector("svg[data-ink]")).length;
      return { count: btns.length, labels, allInk };
    })()
  `);
  ok("工具栏含批注/格式按钮", toolbarState.labels.includes("高亮") && toolbarState.labels.includes("表格") && toolbarState.labels.includes("代码块"), JSON.stringify(toolbarState.labels.slice(0, 6)));

  // 输入一段含批注 + 表格的源码(模拟用户经 API 打内容,再验证 overlay 分片)
  await c.eval(`
    (() => {
      const ta = document.querySelector('textarea[aria-label="笔记正文"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '# 分屏测试\\n\\n选中<span data-annot="highlight">这段高亮</span>,再来<span data-annot="circle">一个圈</span>。\\n\\n| 列A | 列B |\\n|---|---|\\n| 1 | 2 |\\n| 3 | 4 |');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()
  `);
  await sleep(600); // 等 300ms 防抖预览 + 渲染

  // overlay mirror 存在
  const mirrorState = await c.eval(`
    (() => {
      const mirror = document.querySelector('.ll-editor-mirror');
      const spans = [...document.querySelectorAll('.ll-editor-mirror-content span')];
      const tagSegs = spans.filter((s) => s.classList.contains('ll-mirror-tag'));
      const hlSegs = spans.filter((s) => s.classList.contains('ll-mirror-highlight'));
      return { hasMirror: !!mirror, segCount: spans.length, tagSegs: tagSegs.map(s=>s.textContent), hlSegs: hlSegs.map(s=>s.textContent) };
    })()
  `);
  ok("overlay mirror 存在", mirrorState.hasMirror === true);
  ok("标签段被遮蔽(tag 分片)", mirrorState.tagSegs.length > 0, JSON.stringify(mirrorState.tagSegs));
  ok("高亮内容有 CSS 近似底色", mirrorState.hlSegs.some((t) => t.includes("这段高亮")), JSON.stringify(mirrorState.hlSegs));

  // 分屏:右栏预览面板(桌面宽度 >=1024px)
  const previewPane = await c.eval(`
    (() => {
      const el = document.querySelector('[data-preview]');
      return !!el;
    })()
  `);
  ok("分屏预览面板存在", previewPane);

  // 预览面板里表格已渲染(任务 2 点名:打完骨架立刻看到成表)
  const tableRendered = await c.eval(`
    (() => {
      const preview = document.querySelector('[data-preview]');
      const table = preview?.querySelector('[data-slot="table"], table');
      return !!table;
    })()
  `);
  ok("预览面板实时渲染表格", tableRendered);

  await c.screenshot("docs/phase8/shots/3-editor-split.png");

  // 切「阅读」tab(全宽阅读态)
  await c.eval(`
    (() => {
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      const read = tabs.find((t) => t.textContent.trim() === "阅读");
      if (!read) throw new Error("找不到阅读 tab");
      read.scrollIntoView({ block: "center" });
    })()
  `);
  const readTabRect = await c.eval(`
    (() => {
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      const read = tabs.find((t) => t.textContent.trim() === "阅读");
      if (!read) return null;
      const r = read.getBoundingClientRect();
      return { x: r.x + r.width/2, y: r.y + r.height/2 };
    })()
  `);
  if (!readTabRect) throw new Error("找不到阅读 tab");
  await c.clickAt(readTabRect.x, readTabRect.y);
  await sleep(500);
  const readTab = await c.eval(`
    (() => {
      const active = document.querySelector('[data-slot="tabs-trigger"][data-state="active"]');
      return active ? active.textContent.trim() : null;
    })()
  `);
  ok("「阅读」tab 可切换", readTab === "阅读", readTab);
  await c.screenshot("docs/phase8/shots/4-editor-read.png");
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
