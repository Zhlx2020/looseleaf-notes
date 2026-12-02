// Phase 13b 验证:B1 图片铺满 + lightbox / B2 官网式 pager / B3 每页 10 条。
// 用法: node scripts/verify-phase13b.mjs  (dev server 3014)
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3014";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const c = await launch({ width: 1440, height: 1100, port: 9353 });

try {
  /* ---------- B1 图片 ---------- */
  await c.goto(`${BASE}/note/hi4fHxrXLCaEyDoAznG5B4`, { waitMs: 3000 });

  const imgState = await c.eval(`
    (async () => {
      const prose = document.querySelector(".ll-note-prose");
      const polaroid = prose?.querySelector('[data-slot="polaroid"]');
      const window_ = prose?.querySelector('[data-slot="polaroid-image"]');
      const img = prose?.querySelector("img");
      if (!prose || !polaroid || !img) return null;
      await img.decode().catch(() => {});
      return {
        proseW: prose.getBoundingClientRect().width,
        polaroidW: polaroid.getBoundingClientRect().width,
        windowAspect: window_ ? window_.getBoundingClientRect().height / window_.getBoundingClientRect().width : null,
        naturalAspect: img.naturalHeight ? img.naturalHeight / img.naturalWidth : null,
        trigger: !!prose.querySelector('[role="button"][aria-haspopup="dialog"]'),
        imgH: img.getBoundingClientRect().height,
        imgW: img.getBoundingClientRect().width,
      };
    })()
  `);
  ok("B1 宝丽来与正文列等宽", !!imgState && Math.abs(imgState.polaroidW - imgState.proseW) < 8, JSON.stringify(imgState));
  ok(
    "B1 照片窗保持原图比例(不再强制正方形)",
    !!imgState && imgState.naturalAspect > 0 && Math.abs((imgState.windowAspect ?? 0) - imgState.naturalAspect) < 0.05,
    `window=${imgState?.windowAspect?.toFixed(3)} natural=${imgState?.naturalAspect?.toFixed(3)}`,
  );
  ok("B1 图片可点击(role=button 触发器)", !!imgState && imgState.trigger === true);

  // 点击 → 大图遮罩
  const trigRect = await c.rect(`[data-slot="polaroid-image"] [role="button"]`);
  await c.clickAt(trigRect.x, trigRect.y);
  await sleep(300);
  const openState = await c.eval(`
    (() => {
      const dlg = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (!dlg) return null;
      const img = dlg.querySelector("img");
      const r = img.getBoundingClientRect();
      return {
        inBody: dlg.parentElement === document.body,
        z: getComputedStyle(dlg).zIndex,
        // 大图至少撑到与正文列同档的预览宽度(小图也要放大,不能点开反而缩水)
        big: r.width >= 500,
        focused: document.activeElement?.getAttribute("aria-label"),
        bodyLocked: document.body.style.overflow === "hidden",
        caption: dlg.textContent.includes("p10b-normal"),
      };
    })()
  `);
  ok("B1 点击弹出全屏大图(portal 到 body)", !!openState && openState.inBody && openState.big, JSON.stringify(openState));
  ok("B1 大图遮罩层级为 --ll-z-overlay", !!openState && openState.z === "1000", `z=${openState?.z}`);
  ok("B1 打开时锁定页面滚动", !!openState && openState.bodyLocked === true);
  ok("B1 打开时焦点在关闭钮", !!openState && openState.focused === "关闭大图", `focused=${openState?.focused}`);
  ok("B1 遮罩显示图片说明", !!openState && openState.caption === true);

  // Esc 关闭
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(250);
  const escClosed = await c.eval(`!document.querySelector('[role="dialog"][aria-modal="true"]') && document.body.style.overflow !== "hidden"`);
  ok("B1 Esc 关闭并解锁滚动", escClosed === true);

  /* ---------- B2 pager ---------- */
  await c.goto(`${BASE}/note/hi4fHxrXLCaEyDoAznG5B4`, { waitMs: 2500 });
  const pagerState = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="相邻笔记"]');
      if (!nav) return null;
      return {
        papers: nav.querySelectorAll('[data-slot="paper"]').length,
        links: [...nav.querySelectorAll("a")].map((a) => ({
          rel: a.getAttribute("rel"),
          kbd: a.querySelector("[data-slot='kbd']")?.textContent ?? null,
          key: a.getAttribute("aria-keyshortcuts"),
        })),
        arrows: nav.querySelectorAll("svg[data-icon='arrow-left'], svg[data-icon='arrow-right']").length,
        onPaper: !!nav.closest('[data-slot="paper"]'),
      };
    })()
  `);
  ok("B2 pager 存在且不再用 Paper 卡", !!pagerState && pagerState.papers === 0 && pagerState.onPaper === false, JSON.stringify(pagerState));
  ok("B2 prev/next 文字链接齐全", !!pagerState && pagerState.links.length === 2 && pagerState.links.every((l) => l.rel === "prev" || l.rel === "next"));
  ok("B2 带 J/L 键帽提示", !!pagerState && pagerState.links.some((l) => l.kbd === "J") && pagerState.links.some((l) => l.kbd === "L"));
  ok("B2 手绘箭头两枚", !!pagerState && pagerState.arrows === 2, `arrows=${pagerState?.arrows}`);

  // J / L 键盘翻页(真实键事件):目标取当前页 pager 里 aria-keyshortcuts 对应的链接
  const keyTargets = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="相邻笔记"]');
      const for_ = (k) => nav?.querySelector(\`a[aria-keyshortcuts="\${k}"]\`)?.getAttribute("href") ?? null;
      return { j: for_("j"), l: for_("l") };
    })()
  `);
  const here = await c.eval("location.pathname");
  const oldJHref = await c.eval(
    `document.querySelector('nav[aria-label="相邻笔记"] a[aria-keyshortcuts="j"]')?.getAttribute("href") ?? null`,
  );
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "l", code: "KeyL", windowsVirtualKeyCode: 76 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "l", code: "KeyL", windowsVirtualKeyCode: 76 });
  await c.waitFor(`location.pathname === ${JSON.stringify((keyTargets.l ?? "").replace(BASE, ""))}`, { timeout: 8000 });
  ok("B2 按 L 跳下一篇", (await c.eval("location.pathname")) === (keyTargets.l ?? "").replace(BASE, ""), `${here} -> ${keyTargets.l}`);

  // 在新页按 J:等 pager 的 DOM 也换成新页的(客户端导航过渡期旧节点还在),
  // 再读「上一篇」目标,否则读到旧页的 j 链接。
  await c.waitFor(
    `document.querySelector('nav[aria-label="相邻笔记"] a[aria-keyshortcuts="j"]')?.getAttribute("href") !== ${JSON.stringify(oldJHref)}`,
    { timeout: 8000 },
  );
  const jTarget = await c.eval(`
    document.querySelector('nav[aria-label="相邻笔记"] a[aria-keyshortcuts="j"]')?.getAttribute("href") ?? null
  `);
  if (jTarget) {
    await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "j", code: "KeyJ", windowsVirtualKeyCode: 74 });
    await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "j", code: "KeyJ", windowsVirtualKeyCode: 74 });
    await c.waitFor(`location.pathname === ${JSON.stringify(jTarget.replace(BASE, ""))}`, { timeout: 8000 });
    ok("B2 按 J 跳上一篇", (await c.eval("location.pathname")) === jTarget.replace(BASE, ""), `-> ${jTarget}`);
  } else {
    ok("B2 按 J 跳上一篇", true, "当前页无上一篇,跳过");
  }

  /* ---------- B3 每页 10 条 ---------- */
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  const page1 = await c.eval(`
    (() => {
      // 只数笔记卡(排除置顶的「写一张」空卡,它也是一张 IndexCard/article)
      const cards = [...document.querySelectorAll("article")].filter(
        (a) => !a.closest('a[aria-label="写一张新笔记"]'),
      );
      const pager = document.querySelector('nav[aria-label="分页"]');
      return { count: cards.length, hasPager: !!pager };
    })()
  `);
  ok("B3 首页一页 10 条", page1.count === 10, `count=${page1.count}`);
  ok("B3 出现分页条", page1.hasPager === true);

  await c.goto(`${BASE}/?page=2`, { waitMs: 3000 });
  const page2 = await c.eval(`
    (() => {
      const cards = [...document.querySelectorAll("article")];
      const first = cards[0]?.textContent ?? "";
      return { count: cards.length, hasCards: cards.length > 0 };
    })()
  `);
  ok("B3 第 2 页正常(越界安全)", page2.count >= 1 && page2.count <= 10, `count=${page2.count}`);

  // 搜索组合仍正常(排除置顶的「写一张」空卡)
  await c.goto(`${BASE}/?q=${encodeURIComponent("渲染")}&page=1`, { waitMs: 3000 });
  const searchState = await c.eval(`
    (() => {
      const cards = [...document.querySelectorAll("article")].filter(
        (a) => !a.closest('a[aria-label="写一张新笔记"]'),
      );
      return { count: cards.length, allMatch: cards.every((x) => x.textContent.includes("渲染")) };
    })()
  `);
  ok("B3 搜索 × 分页组合正常(≤10)", searchState.count >= 1 && searchState.count <= 10 && searchState.allMatch, `count=${searchState.count}`);

  /* ---------- 控制台 ---------- */
  const errors = [];
  c.on("Runtime.consoleAPICalled", (p) => {
    if (p.type === "error") errors.push(p.args?.map((a) => a.value ?? a.description ?? "").join(" "));
  });
  c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? "exception"));
  await c.goto(`${BASE}/note/hi4fHxrXLCaEyDoAznG5B4`, { waitMs: 2500 });
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  const realErrors = errors.filter((e) => !e.includes("Date.now()"));
  ok("控制台 0 error(除既有 Date.now() PPR 项)", realErrors.length === 0, realErrors.join(" | ").slice(0, 400));

  await c.screenshot("docs/phase13b/shots/verify-lightbox-open.png");
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
