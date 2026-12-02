// Phase 16 验收:写一张 88px 空白卡 + 首页滚轮修复(CDP 真浏览器)。
// 用法:P16_BASE=http://localhost:3021 node scripts/verify-p16.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P16_BASE ?? "http://localhost:3021";
const SHOTS = "docs/phase16/shots";
mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
}

const browser = await launch({ width: 1280, height: 900, port: 9344 });
setTimeout(() => { console.error("WATCHDOG"); process.exit(2); }, 120000);

const consoleErrors = [];
browser.on("Runtime.exceptionThrown", (p) => consoleErrors.push(p.exceptionDetails?.text ?? "exception"));
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") consoleErrors.push(p.args?.map((a) => a.value ?? a.description).join(" "));
});

const scrollState = () =>
  browser.eval(`(() => {
    const vp = document.querySelector('[data-slot="scroll-area-viewport"]');
    return { y: window.scrollY, vt: vp ? vp.scrollTop : null, overflow: vp ? getComputedStyle(vp).overflowY : null };
  })()`);

async function wheelAt(x, y, { times = 1, delta = 120, gap = 0 } = {}) {
  await browser.eval("window.scrollTo(0,0)");
  await browser.eval(`(() => { const vp=document.querySelector('[data-slot="scroll-area-viewport"]'); if (vp) vp.scrollTop=0; })()`);
  await sleep(450);
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
  const before = await scrollState();
  for (let i = 0; i < times; i++) {
    await browser.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: delta, button: "none" });
    if (gap) await sleep(gap);
  }
  await sleep(400);
  const after = await scrollState();
  return { before, after, dy: after.y - before.y, expected: times * delta };
}

async function shot(path, clip) {
  const params = { format: "png", captureBeyondViewport: false };
  if (clip) params.clip = { ...clip, scale: 1 };
  const r = await browser.send("Page.captureScreenshot", params);
  writeFileSync(path, Buffer.from(r.data, "base64"));
  return path;
}

try {
  await browser.goto(BASE + "/", { waitMs: 4500 });
  await browser.waitFor(`!!document.querySelector('a[aria-label="写一张新笔记"]')`, { timeout: 30000 });
  await sleep(700);

  // ---------- 1. 写一张空白卡形态 ----------
  const card = await browser.eval(`(() => {
    const a = document.querySelector('a[aria-label="写一张新笔记"]');
    const paper = a.querySelector('[data-slot="paper"]');
    const r = paper.getBoundingClientRect();
    const cs = getComputedStyle(paper);
    const kbd = a.querySelector('[data-slot="kbd"]');
    const pencil = a.querySelector('svg');
    return {
      count: document.querySelectorAll('a[aria-label="写一张新笔记"]').length,
      newLinks: [...document.querySelectorAll('a[href^="/note/new"]')].length,
      height: r.height, width: r.width,
      padding: cs.padding,
      display: cs.display,
      alignItems: cs.alignItems,
      text: a.innerText.replace(/\\s+/g, " ").trim(),
      hasPencil: !!pencil,
      kbd: kbd ? { text: kbd.textContent.trim(), h: kbd.getBoundingClientRect().height } : null,
      fontSize: getComputedStyle(a.querySelector('span.font-body')).fontSize,
      fontWeight: getComputedStyle(a.querySelector('span.font-body')).fontWeight,
    };
  })()`);
  check("写一张卡存在且全站仅 1 个新建入口", card.count === 1 && card.newLinks === 1, { count: card.count, newLinks: card.newLinks });
  check("空白卡高 88px", Math.abs(card.height - 88) < 0.6, card.height);
  check("内边距 20×24", card.padding === "20px 24px", card.padding);
  check("手绘铅笔图标存在", card.hasPencil);
  check("「写一张」18px/600", card.text.includes("写一张") && card.fontSize === "18px" && card.fontWeight === "600", { text: card.text, fontSize: card.fontSize, fontWeight: card.fontWeight });
  check("右侧 N 手绘键帽", !!card.kbd && card.kbd.text === "N" && card.kbd.h === 24, card.kbd);
  check("顶栏无第二个新建入口", (await browser.eval(`!!document.querySelector('header a[href^="/note/new"]')`)) === false);

  // 搜索去重仍成立
  const searchCount = await browser.eval(`document.querySelectorAll('input[type="search"]').length`);
  check("全页搜索框仅 1 个(去重未回退)", searchCount === 1, searchCount);

  // 截图:整页 + 卡面特写
  await browser.eval("window.scrollTo(0,0)");
  await sleep(300);
  await shot(join(SHOTS, "1-home-new-card.png"));
  const paperRect = await browser.rect('a[aria-label="写一张新笔记"] [data-slot="paper"]');
  await shot(join(SHOTS, "2-write-card-close.png"), {
    x: paperRect.left - 6,
    y: paperRect.top - 6,
    width: paperRect.w + 12,
    height: paperRect.h + 12,
  });

  // ---------- 2. 滚轮:修后 ----------
  const note = await browser.rect('li:nth-child(2) article');
  const afterOne = await wheelAt(paperRect.x, paperRect.y);
  check("修后:悬停空白卡,单格滚轮 120px 全额生效", afterOne.dy === 120, afterOne);
  const afterThree = await wheelAt(paperRect.x, paperRect.y, { times: 3, gap: 80 });
  check("修后:悬停空白卡,三格滚轮 360px 全额生效", afterThree.dy === 360, afterThree);
  const afterNote = await wheelAt(note.x, note.y);
  check("修后:悬停笔记卡,单格滚轮 120px 全额生效", afterNote.dy === 120, afterNote);

  // ---------- 3. 因果复现:把内层 viewport 还原成可滚(修前) ----------
  await browser.eval(`(() => {
    const s = document.createElement('style');
    s.id = 'p16-prefix-sim';
    s.textContent = '.ll-timeline-desk [data-slot="scroll-area-viewport"] { overflow: hidden scroll !important; }';
    document.head.appendChild(s);
  })()`);
  await sleep(400);
  const beforeOne = await wheelAt(paperRect.x, paperRect.y);
  const beforeThree = await wheelAt(paperRect.x, paperRect.y, { times: 3, gap: 80 });
  check("修前复现:悬停卡片单格被 4px 内层滚动吃掉(dy=0)", beforeOne.dy === 0 && beforeOne.after.vt === 4, beforeOne);
  check("修前复现:三格只走 240px(丢一格)", beforeThree.dy === 240, beforeThree);
  await browser.eval(`document.getElementById('p16-prefix-sim')?.remove()`);
  await sleep(300);
  const afterRestored = await wheelAt(paperRect.x, paperRect.y, { times: 3, gap: 80 });
  check("移除复现样式后恢复:三格 360px", afterRestored.dy === 360, afterRestored);

  // ---------- 4. 空态光标仍在闪 ----------
  // 侧栏分册签是 button(onClick → router.push),不是链接
  const clickedEmptyBook = await browser.eval(`(() => {
    const b = [...document.querySelectorAll('nav button')].find((x) => x.textContent.includes('手绘笔记'));
    if (!b) return false;
    b.click();
    return true;
  })()`);
  if (clickedEmptyBook) {
    await sleep(2800);
    const empty = await browser.eval(`(() => {
      const root = document.querySelector('[data-slot="empty"]') || document.querySelector('[data-slot="paper"]');
      const caret = document.querySelector('.animate-pulse');
      return { hasEmpty: !!root, hasCaret: !!caret, search: location.search, text: document.body.innerText.slice(0, 160) };
    })()`);
    check("空分册空态存在且光标仍在闪", empty.hasEmpty && empty.hasCaret && empty.search.includes("view="), empty);
    await shot(join(SHOTS, "3-empty-cursor.png"));
  } else {
    check("空分册空态存在且光标仍在闪", false, "找不到空分册按钮");
  }

  check("控制台 0 error", consoleErrors.length === 0, consoleErrors.slice(0, 3));
} finally {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  console.log(JSON.stringify(results.filter((r) => /滚轮|复现/.test(r.name)).map((r) => ({ name: r.name, dy: r.detail?.dy, expected: r.detail?.expected, vp: r.detail?.after?.vt })), null, 2));
  await browser.close();
  process.exit(failed.length ? 1 : 0);
}
