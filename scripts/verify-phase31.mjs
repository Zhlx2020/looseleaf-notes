// Phase 31 验收:
// 1) TOC 回到右侧(官方位置),内部不再有黑色方块边框(无 border / outline / 未就绪 ink-host)
// 2) 左栏信息纸卡:元信息 + 同一册最近 3 条,xl 显示、与右 TOC 对称
// 3) 点击相关笔记可跳转;TOC 锚点仍可用
// 4) <1280 与 375 窄屏两侧全隐,正文仍居中、无横向溢出
// 用法:BASE=http://localhost:3036 NOTE=<笔记 id> node scripts/verify-phase31.mjs
import { mkdirSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3036";
const NOTE = process.env.NOTE ?? "MRhk47CU7SkXaYQH3cdoR8";
const OUT = "docs/phase31/shots";
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`);
};

const errors = [];
const hydration = [];
function watch(c) {
  c.on("Runtime.consoleAPICalled", (p) => {
    const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
    if (p.type === "error" || p.type === "warning") {
      if (/Date\.now|blocking-prerender|prerender/i.test(text)) return; // 既有 PPR dev 警告
      errors.push(text);
    }
    if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
  });
  c.on("Runtime.exceptionThrown", (p) =>
    errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
  );
}

/** 把指针移开,避免 hover 的 ll-swipe 黄底混进交付截图。 */
const parkMouse = (c) => c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2, button: "none" });

const hideDev = (c) =>
  c.eval(`(() => {
    if (!document.getElementById("__p31_hide_dev")) {
      const s = document.createElement("style");
      s.id = "__p31_hide_dev";
      s.textContent = "nextjs-portal{display:none !important}";
      document.head.appendChild(s);
    }
  })()`);

/** 量测 TOC / 信息栏 / 正文纸的相对位置。 */
const layout = () =>
  (() => {
    const paper = document.querySelector('article[data-slot="paper"][data-stock="paper"]');
    const toc = document.querySelector('[data-slot="docs-toc"]');
    const tocPaper = toc?.querySelector('[data-slot="paper"]');
    const rail = document.querySelector('[data-slot="note-meta-rail"]');
    const railPaper = rail?.querySelector('[data-slot="paper"]');
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const visible = (el) => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    const main = document.querySelector("main");
    return {
      viewport: innerWidth,
      contentWidth: document.documentElement.clientWidth,
      mainRight: main ? Math.round(main.getBoundingClientRect().right) : innerWidth,
      paper: box(paper),
      toc: box(toc),
      tocPaper: box(tocPaper),
      rail: box(rail),
      railPaper: box(railPaper),
      tocVisible: visible(toc),
      railVisible: visible(rail),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })();

/** 两颗纸签内部不允许出现任何可见 border / outline / 未就绪 ink-host。 */
const frameAudit = () =>
  (() => {
    const roots = [
      document.querySelector('[data-slot="docs-toc"]'),
      document.querySelector('[data-slot="note-meta-rail"]'),
    ].filter(Boolean);
    const hits = [];
    for (const root of roots) {
      const all = [root, ...root.querySelectorAll("*")];
      for (const el of all) {
        const cs = getComputedStyle(el);
        const sides = ["Top", "Right", "Bottom", "Left"];
        const border = sides.some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== "none");
        const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
        if (border || outline) {
          hits.push({ tag: el.tagName, slot: el.getAttribute("data-slot"), border: `${cs.borderTopWidth} ${cs.borderTopStyle}`, outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}` });
        }
      }
      const notReady = [...root.querySelectorAll("[data-ink-host]:not([data-ink-ready])")];
      for (const el of notReady) hits.push({ tag: el.tagName, slot: el.getAttribute("data-slot"), inkHost: "not-ready" });
    }
    return hits;
  })();

/* ========== xl:1440 ========== */
const c = await launch({ width: 1440, height: 1200, port: 9449 });
watch(c);
await c.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
await c.goto(`${BASE}/note/${NOTE}`, { waitMs: 4200 });
await hideDev(c);
await sleep(900);

const xl = await c.eval(`(${layout.toString()})()`);
console.log("xl layout:", JSON.stringify(xl));

check("xl:右侧 TOC 可见", xl.tocVisible && xl.tocPaper, JSON.stringify(xl.tocPaper));
check("xl:左信息栏可见", xl.railVisible && xl.railPaper, JSON.stringify(xl.railPaper));
check(
  "xl:TOC 在纸右侧、间距 24",
  xl.tocPaper && xl.paper && xl.tocPaper.left >= xl.paper.right + 20,
  `toc.left=${xl.tocPaper?.left} paper.right=${xl.paper?.right}`,
);
check(
  "xl:信息栏在纸左侧、间距 24",
  xl.railPaper && xl.paper && xl.railPaper.right <= xl.paper.left - 20,
  `rail.right=${xl.railPaper?.right} paper.left=${xl.paper?.left}`,
);
check(
  "xl:正文纸仍居中",
  xl.paper && Math.abs((xl.paper.left + xl.paper.right) / 2 - xl.viewport / 2) <= 12,
  `paperCenter=${xl.paper ? Math.round((xl.paper.left + xl.paper.right) / 2) : "?"} viewport=${xl.viewport}`,
);
check(
  "xl:左右对称(两侧留白宽度接近)",
  xl.railPaper && xl.tocPaper && Math.abs(xl.railPaper.left - (xl.mainRight - xl.tocPaper.right)) <= 6,
  `leftGutter=${xl.railPaper?.left} rightGutter=${xl.tocPaper ? xl.mainRight - xl.tocPaper.right : "?"}`,
);
check("xl:无横向溢出", xl.overflowX <= 0, `overflowX=${xl.overflowX}`);

const frames = await c.eval(`(${frameAudit.toString()})()`);
check("xl:两侧纸签无 border/outline/未就绪 ink-host(无黑框)", frames.length === 0, JSON.stringify(frames));

const meta = await c.eval(`(() => {
  const rail = document.querySelector('[data-slot="note-meta-rail"]');
  const text = rail?.innerText ?? "";
  return {
    hasTime: /\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}/.test(text),
    hasCount: /\\d+ 字/.test(text),
    hasBook: /手绘笔记|散页/.test(text),
    hasTags: text.includes("#"),
    related: [...(rail?.querySelectorAll("nav li a") ?? [])].map((a) => ({ href: a.getAttribute("href"), text: a.innerText.replace(/\\n/g, " | ") })),
  };
})()`);
check("信息栏含创建时间/字数/分册/标签", meta.hasTime && meta.hasCount && meta.hasBook && meta.hasTags, JSON.stringify(meta));
check("同一册列出 3 条相关笔记", meta.related.length === 3, meta.related.map((r) => r.href).join(","));

await c.screenshot(`${OUT}/1-xl-left-rail-right-toc.png`);

// 高清局部(scale 2,交付时按 1:1 查看,不产生缩放暗晕)
for (const [name, sel] of [
  ["2-xl-right-toc", '[data-slot="docs-toc"]'],
  ["3-xl-left-rail", '[data-slot="note-meta-rail"]'],
]) {
  const r = await c.rect(sel);
  const shot = await c.send("Page.captureScreenshot", {
    format: "png",
    // 左侧回形针 / 顶部胶带会探出纸外,留 40px 边距,别把装饰裁掉
    clip: { x: r.left - 40, y: r.top - 40, width: r.w + 80, height: Math.min(r.h + 80, 560), scale: 2 },
  });
  const { writeFileSync } = await import("node:fs");
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(shot.data, "base64"));
}

// 点击相关笔记 → 跳转
const firstRelatedTitle = meta.related[0].text.split(" | ")[0];
const firstRelated = await c.rect('[data-slot="note-meta-rail"] nav li a');
await c.clickAt(firstRelated.x, firstRelated.y);
await sleep(300);
await c.waitFor(`location.pathname !== "/note/${NOTE}"`, { timeout: 8000 });
await c.waitFor(`document.querySelector("h1")?.innerText.includes(${JSON.stringify(firstRelatedTitle)})`, { timeout: 10000 });
const navigated = await c.eval(`({ path: location.pathname, title: document.querySelector("h1")?.innerText?.slice(0, 40) ?? "" })`);
check(
  "点击相关笔记跳转(URL + 标题都换成目标篇)",
  navigated.path.startsWith("/note/") && navigated.path !== `/note/${NOTE}` && navigated.title.includes(firstRelatedTitle),
  JSON.stringify(navigated),
);
await sleep(800);
await hideDev(c);
await parkMouse(c);
await sleep(200);
await c.screenshot(`${OUT}/4-related-click.png`);

// 回到目标笔记,验证 TOC 锚点
await c.goto(`${BASE}/note/${NOTE}`, { waitMs: 3500 });
await hideDev(c);
await sleep(500);
const tocLinks = await c.eval(`[...document.querySelectorAll('[data-slot="docs-toc"] a')].map((a) => ({ href: a.getAttribute("href"), text: a.innerText }))`);
check("TOC 列出全部章节", tocLinks.length >= 5, `items=${tocLinks.length}`);
const target = tocLinks[1]; // 第二章:页面有足够行程把它滚到顶部,高亮可稳定跟随
await c.click(`[data-slot="docs-toc"] a[href="${target.href}"]`);
await c.waitFor(
  `document.querySelector('[data-slot="docs-toc"] a[aria-current="location"]')?.innerText === ${JSON.stringify(target.text)}`,
  { timeout: 6000 },
).catch(() => {});
const anchor = await c.eval(`({ hash: location.hash, scrollY: Math.round(scrollY), active: document.querySelector('[data-slot="docs-toc"] a[aria-current="location"]')?.innerText ?? "" })`);
check("TOC 锚点点击仍可用", anchor.hash === target.href && anchor.scrollY > 200, JSON.stringify(anchor));
check("TOC 当前项高亮跟随", anchor.active === target.text, `active=${anchor.active}`);

// sticky:向下滚动后,两张纸签仍贴在 top-24
await c.eval(`scrollTo(0, 900)`);
await sleep(700);
const sticky = await c.eval(`(() => {
  const t = document.querySelector('[data-slot="docs-toc"] [data-slot="paper"]')?.getBoundingClientRect();
  const r = document.querySelector('[data-slot="note-meta-rail"] [data-slot="paper"]')?.getBoundingClientRect();
  return { scrollY: Math.round(scrollY), tocTop: t ? Math.round(t.top) : null, railTop: r ? Math.round(r.top) : null };
})()`);
check("滚动后左右纸签 sticky 跟随", sticky.scrollY > 500 && sticky.tocTop === 96 && sticky.railTop === 96, JSON.stringify(sticky));
await parkMouse(c);
await sleep(200);
await c.screenshot(`${OUT}/7-xl-sticky-scroll.png`);

await c.close();

/* ========== 1280 以下:1100 ========== */
const c2 = await launch({ width: 1100, height: 1000, port: 9450 });
watch(c2);
await c2.goto(`${BASE}/note/${NOTE}`, { waitMs: 3500 });
await hideDev(c2);
await sleep(500);
const mid = await c2.eval(`(${layout.toString()})()`);
check("1100:两侧纸签全隐", !mid.tocVisible && !mid.railVisible, `toc=${mid.tocVisible} rail=${mid.railVisible}`);
check("1100:正文纸仍居中", Math.abs((mid.paper.left + mid.paper.right) / 2 - mid.viewport / 2) <= 12, `paperCenter=${Math.round((mid.paper.left + mid.paper.right) / 2)} viewport=${mid.viewport}`);
check("1100:无横向溢出", mid.overflowX <= 0, `overflowX=${mid.overflowX}`);
await c2.screenshot(`${OUT}/5-1100-both-hidden.png`);
await c2.close();

/* ========== 375 窄屏 ========== */
const c3 = await launch({ width: 375, height: 812, port: 9451 });
watch(c3);
await c3.goto(`${BASE}/note/${NOTE}`, { waitMs: 3500 });
await hideDev(c3);
await sleep(500);
const narrow = await c3.eval(`(${layout.toString()})()`);
check("375:两侧纸签全隐", !narrow.tocVisible && !narrow.railVisible, `toc=${narrow.tocVisible} rail=${narrow.railVisible}`);
check("375:无横向溢出", narrow.overflowX <= 0, `overflowX=${narrow.overflowX}`);
check("375:正文纸宽度贴边(不挤压)", narrow.paper.w > 300 && narrow.paper.w <= 375, `paperW=${narrow.paper.w}`);
await c3.screenshot(`${OUT}/6-375-narrow.png`);
await c3.close();

/* ========== 控制台 ========== */
check("无 console error", errors.length === 0, errors.slice(0, 3).join(" | "));
check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 3).join(" | "));

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
process.exitCode = failed.length ? 1 : 0;
