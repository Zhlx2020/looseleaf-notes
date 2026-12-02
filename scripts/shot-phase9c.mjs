// Phase 9c 渲染层截图 + 断言:待办勾选框、quote 引用、搜索命中、分页禁用态、空态引导。
// 用法: node scripts/shot-phase9c.mjs
import { mkdirSync } from "node:fs";
import { launch } from "./cdp.mjs";

const OUT = "C:/Users/zlx/Documents/AIwork/qoder/app-p9c/docs/phase9c/shots";
const BASE = "http://localhost:3007";
const NOTE = "YkkuAgTgukiErjX5xQorTb"; // 待办与引用渲染验收
mkdirSync(OUT, { recursive: true });

const consoleMsgs = [];
const c = await launch({ width: 1440, height: 1000 });
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    consoleMsgs.push(`[${p.type}] ${p.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  }
});
c.on("Runtime.exceptionThrown", (p) => {
  consoleMsgs.push(`[exception] ${(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "").slice(0, 300)}`);
});

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

try {
  /* ---------- 1) 详情页:待办勾选框 + quote ---------- */
  await c.goto(`${BASE}/note/${NOTE}`, { waitMs: 4000 });
  await c.waitFor(`document.querySelector('[data-slot="checkbox"]')`, { timeout: 10000 }).catch(() => {});

  const boxes = await c.eval(`(() => {
    const boxes = [...document.querySelectorAll('[data-slot="checkbox"]')];
    return boxes.map((b) => ({ state: b.getAttribute('data-state'), svg: !!b.querySelector('svg'), ariaHidden: b.getAttribute('aria-hidden') }));
  })()`);
  check("checkbox 渲染为手绘组件", boxes.length === 3, `共 ${boxes.length} 个`);
  check("checkbox 勾选状态正确", boxes.filter((b) => b.state === "checked").length === 1 && boxes.filter((b) => b.state === "unchecked").length === 2, JSON.stringify(boxes.map((b) => b.state)));
  check("checkbox 带 ink svg", boxes.every((b) => b.svg));
  check("checkbox 纯装饰(aria-hidden)", boxes.every((b) => b.ariaHidden === "true"));

  const srInputs = await c.eval(`document.querySelectorAll('.ll-note-prose li input[type="checkbox"].sr-only').length`);
  check("sr-only 原生 input 保留(li:has 与读屏)", srInputs === 3, `共 ${srInputs}`);

  const quote = await c.eval(`(() => {
    const q = document.querySelector('[data-slot="quote"]');
    if (!q) return null;
    const t = q.querySelector('[data-slot="quote-text"]');
    const cs = getComputedStyle(t);
    return { hasSvg: !!t.querySelector('svg'), fontFamily: cs.fontFamily.slice(0, 40), borderLeft: cs.borderLeftWidth, color: cs.color };
  })()`);
  check("quote 渲染为官方组件", !!quote, JSON.stringify(quote ?? {}));
  check("quote 引文用系统字体(非手写体)", quote && /Segoe|system|PingFang|YaHei|sans-serif/i.test(quote.fontFamily), quote?.fontFamily);
  check("quote 无残留左边框", quote && quote.borderLeft === "0px", quote?.borderLeft);

  await c.screenshot(`${OUT}/1-note-task-quote.png`);

  // 勾选框局部放大截图
  const liRect = await c.eval(`(() => {
    const li = document.querySelector('.ll-note-prose li:has([data-slot="checkbox"])');
    const ul = li?.closest('ul');
    const r = ul?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
  })()`);
  if (liRect) {
    await c.send("Page.captureScreenshot", { format: "png" }).then(() => {}); // warm
    const shot = await c.send("Page.captureScreenshot", {
      format: "png",
      clip: { x: Math.max(0, liRect.x - 40), y: Math.max(0, liRect.y - 30), width: Math.min(liRect.w + 80, 900), height: liRect.h + 60, scale: 2 },
    });
    const { writeFileSync } = await import("node:fs");
    writeFileSync(`${OUT}/2-task-checkboxes.png`, Buffer.from(shot.data, "base64"));
    check("勾选框局部截图", true);
  }

  /* ---------- 2) 搜索命中新样式 ---------- */
  await c.goto(`${BASE}/?q=验收`, { waitMs: 3500 });
  const markInfo = await c.eval(`(() => {
    const m = document.querySelector('article mark, [data-slot] mark, main mark');
    if (!m) return null;
    const cs = getComputedStyle(m);
    return { bg: cs.backgroundColor, weight: cs.fontWeight, deco: cs.textDecorationLine, decoColor: cs.textDecorationColor };
  })()`);
  check("搜索命中标记存在", !!markInfo, JSON.stringify(markInfo ?? {}));
  const transparent = markInfo && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(markInfo.bg);
  check("命中样式:透明底 + 粗体 + 下划线", !!(transparent && markInfo.weight === "700" && markInfo.deco.includes("underline")), JSON.stringify(markInfo ?? {}));
  await c.screenshot(`${OUT}/3-search-hit.png`);

  /* ---------- 3) 分页禁用态 ---------- */
  await c.goto(`${BASE}/?page=2`, { waitMs: 3500 });
  const pager = await c.eval(`(() => {
    const links = [...document.querySelectorAll('[data-slot="pagination-link"]')];
    return links.map((a) => ({
      label: a.getAttribute('aria-label'),
      ariaDisabled: a.getAttribute('aria-disabled'),
      cursor: getComputedStyle(a).cursor,
      border: getComputedStyle(a).borderTopWidth + ' ' + getComputedStyle(a).borderTopStyle,
      borderColor: getComputedStyle(a).borderTopColor,
      dashedLayerHidden: (() => { const g = a.querySelector('svg g[data-layer="disabled"]'); return g ? getComputedStyle(g).display : 'no-layer'; })(),
    }));
  })()`);
  check("分页条存在", pager.length === 2, JSON.stringify(pager));
  const nextBtn = pager.find((p) => p.label === "下一页");
  check("下一页禁用态:aria-disabled", nextBtn?.ariaDisabled === "true", nextBtn?.ariaDisabled);
  check("下一页禁用态:cursor-not-allowed", nextBtn?.cursor === "not-allowed", nextBtn?.cursor);
  check("下一页禁用态:实线描边(非虚线)", nextBtn?.border?.includes("solid"), nextBtn?.border);
  await c.eval(`document.querySelector('[data-slot="pagination"]')?.scrollIntoView({ block: "center" })`);
  await new Promise((r) => setTimeout(r, 600));
  await c.screenshot(`${OUT}/4-pagination-disabled.png`);

  /* ---------- 4) 搜索空态引导 ---------- */
  await c.goto(`${BASE}/?q=齄瓿鼙鬻`, { waitMs: 3500 });
  const emptyText = await c.eval(`document.body.innerText.includes('跨批注边界的词可能搜不到')`);
  check("空态引导文案出现", emptyText === true);
  await c.screenshot(`${OUT}/5-search-empty.png`);

  /* ---------- 5) hydration / 控制台 ---------- */
  const hydration = consoleMsgs.filter((m) => /hydrat|did not match|Text content|Expected server HTML/i.test(m));
  check("无 hydration mismatch 警告", hydration.length === 0, hydration.join(" | ").slice(0, 200));
  const errors = consoleMsgs.filter((m) => m.startsWith("[exception]") || (m.startsWith("[error]") && !/Download the React DevTools/i.test(m)));
  check("无控制台 error/exception", errors.length === 0, errors.join(" | ").slice(0, 300));

  console.log("\n--- 全部 console warning/error ---");
  for (const m of consoleMsgs.slice(0, 20)) console.log(m);
} finally {
  await c.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
if (failed.length) process.exit(1);
