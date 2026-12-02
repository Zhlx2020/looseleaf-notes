// Phase 14a 交付截图 + 量测:去提示后的详情页 / 返回钮新样式(hover) / 宽屏版心平衡。
// 用法: node scripts/shot-phase14a.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3019";
const SHORT = "C7VFmCFVrQmSsDLQv7PBa9"; // 短笔记:页脚直接跟在正文后,便于验证提示已删
const RICH = "kKgjMmxb8ZfZBq4Hf8Ak5F"; // 富文本:有 H2,宽屏出现左侧纸签索引

const out = (name) => `docs/phase14a/shots/${name}`;
const results = [];

function record(url, data) {
  results.push({ url, ...data });
}

const c = await launch({ width: 1440, height: 1450, port: 9356 });
const consoleErrors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") consoleErrors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) => consoleErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"));

try {
  // 1) 去提示后详情页:短笔记整页可见,页脚(时间·字数)直接接在正文后
  await c.goto(`${BASE}/note/${SHORT}`, { waitMs: 3000 });
  await c.screenshot(out("1-detail-no-hint.png"));
  record(`${BASE}/note/${SHORT}`, {
    hintPresent: await c.eval(`document.body.innerText.includes("提示:在编辑器的")`),
    footerAfterProse: await c.eval(`(() => {
      const footer = document.querySelector("article footer");
      const hint = [...document.querySelectorAll("article p")].find((p) => p.textContent.includes("提示:在编辑器的"));
      return { footer: !!footer, hint: !!hint };
    })()`),
  });

  // 2) 返回钮新样式 + hover(真实鼠标移到链接上,触发 ll-swipe)
  await c.goto(`${BASE}/note/${SHORT}`, { waitMs: 2500 });
  const link = await c.rect('main a[href="/"]');
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: link.x, y: link.y, button: "none" });
  await sleep(500);
  await c.screenshot(out("2-back-link-hover.png"));
  record("back-link", {
    rect: link,
    label: await c.eval(`(() => { const a = document.querySelector('main a[href="/"]'); return a?.innerText.trim(); })()`),
    hasInkArrow: await c.eval(`!!document.querySelector('main a[href="/"] svg[data-icon="arrow-left"]')`),
    hoveredBackground: await c.eval(`getComputedStyle(document.querySelector('main a[href="/"]')).backgroundColor`),
    hoveredColor: await c.eval(`getComputedStyle(document.querySelector('main a[href="/"]')).color`),
  });

  // 3) 宽屏版心平衡:1440 下纸居中,左侧纸签索引填住左栏
  await c.goto(`${BASE}/note/${RICH}`, { waitMs: 3000 });
  await c.screenshot(out("3-wide-balance.png"));
  record(`${BASE}/note/${RICH}`, {
    measure: await c.eval(`(() => {
      const article = document.querySelector("main article");
      const toc = document.querySelector('nav[aria-label="本篇目录"]');
      const a = article.getBoundingClientRect();
      const t = toc ? toc.getBoundingClientRect() : null;
      return {
        viewport: window.innerWidth,
        paper: { left: Math.round(a.left), right: Math.round(a.right), width: Math.round(a.width) },
        paperCenter: Math.round(a.left + a.width / 2),
        viewportCenter: Math.round(window.innerWidth / 2),
        toc: t ? { left: Math.round(t.left), right: Math.round(t.right), width: Math.round(t.width) } : null,
        tocGap: t ? Math.round(a.left - t.right) : null,
        leftGutter: t ? Math.round(t.left) : Math.round(a.left),
        rightGutter: Math.round(window.innerWidth - a.right),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`),
  });
} finally {
  await c.close();
}

console.log(JSON.stringify({ results, consoleErrors, hydration }, null, 2));
