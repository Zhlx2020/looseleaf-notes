// Phase 46 验收:画布纸纹可见性
// 用法: TAG=before|after BASE=http://localhost:3051 node scripts/verify-phase46.mjs
//
// 产出 docs/phase46/shots/<TAG>-*.png 与 <TAG>-report.json
// 覆盖:
// 1) 画布与 ll-paper 同框 2x 特写(面板头部纸面 + 画布顶部)
// 2) 画布纸纹特写 2x(空白区)
// 3) 与首页「写一张」纸卡 2x 对照
// 4) 平铺区像素标准差(纹理可见性的量化指标,before/after 对比)
// 5) 绘制不被拦截;导出 PNG 仍为干净纸色
// 6) 系统深色下纸仍浅色
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3051").replace(/\/$/, "");
const TAG = process.env.TAG ?? "after";
const OUT = "docs/phase46/shots";
mkdirSync(OUT, { recursive: true });

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const MEMOS = (env.MEMOS_BASE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
if (!PAT) throw new Error("MEMOS_PAT 未配置");

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`);
};

async function memos(method, path, body) {
  const res = await fetch(MEMOS + path, {
    method,
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const stamp = String(Date.now()).slice(-6);
const DEMO_USER = `p46demo${stamp}`;
const DEMO_PASS = `p46-demo-${stamp}`;
let noteId = null;
let noteId2 = null;

async function signin() {
  const res = await fetch(`${BASE}/api/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: DEMO_USER, password: DEMO_PASS }),
  });
  if (!res.ok) throw new Error(`signin failed: ${res.status} ${await res.text()}`);
  const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get("set-cookie") ?? "";
  const pair = setCookie.split(";")[0];
  if (!pair.startsWith("ll_session=")) throw new Error(`unexpected cookie: ${pair}`);
  return pair;
}

async function createNote(cookie) {
  const res = await fetch(`${BASE}/api/memos`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      content: "# 画布纸纹可见性\n\n用于 Phase 46 截图:验证画布与全站纸卡同观感。",
      visibility: "PRIVATE",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`create memo failed: ${res.status} ${JSON.stringify(json)}`);
  return json.note.id;
}

/** 2x 特写:deviceScaleFactor=2,clip scale=1 → 输出即 2x CSS 像素。 */
async function shotClip2x(c, path, rect) {
  const r = await c.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: rect.left, y: rect.top, width: rect.w, height: rect.h, scale: 1 },
    captureBeyondViewport: false,
  });
  writeFileSync(path, Buffer.from(r.data, "base64"));
  return r.data;
}

const HELPERS = `
window.__draw = (points) => {
  const el = document.querySelector('[aria-label="手绘画板"]');
  const ev = (type, p, buttons) => new PointerEvent(type, {
    bubbles: true, cancelable: true, composed: true,
    pointerId: 9, pointerType: "mouse", isPrimary: true,
    button: 0, buttons,
    clientX: p[0], clientY: p[1],
    pressure: buttons ? 0.5 : 0, width: 1, height: 1,
  });
  el.dispatchEvent(ev('pointerdown', points[0], 1));
  for (const p of points.slice(1)) el.dispatchEvent(ev('pointermove', p, 1));
  el.dispatchEvent(ev('pointerup', points[points.length - 1], 0));
  return points.length;
};
window.__inkPixels = () => {
  const root = document.querySelector('[aria-label="手绘画板"]');
  const cs = root ? root.querySelectorAll("canvas") : [];
  let total = 0, ink = 0;
  for (const cv of cs) {
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) continue;
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    for (let i = 0; i < d.length; i += 4 * 17) {
      total++;
      if (d[i + 3] > 0 && (d[i] < 200 || d[i + 1] < 200 || d[i + 2] < 200)) ink++;
    }
  }
  return { canvases: cs.length, total, ink };
};
// 截图 dataURL → 亮度通道均值/标准差 + 相邻像素平均绝对差(纹理颗粒度)。
// crop 用输出像素坐标(2x 截图的输出像素),省略则统计整图。
window.__imgStats = async (dataUrl, crop) => {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const cr = crop ?? { x: 0, y: 0, w: cv.width, h: cv.height };
  const d = ctx.getImageData(cr.x, cr.y, cr.w, cr.h).data;
  const lum = [];
  for (let i = 0; i < d.length; i += 4) lum.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
  const n = lum.length;
  const mean = lum.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  let diff = 0, cnt = 0;
  for (let y = 0; y < cr.h; y++) {
    for (let x = 1; x < cr.w; x++) {
      const i = y * cr.w + x;
      diff += Math.abs(lum[i] - lum[i - 1]); cnt++;
    }
  }
  return { width: cr.w, height: cr.h, mean: +mean.toFixed(2), sd: +sd.toFixed(3), grad: +(diff / cnt).toFixed(3) };
};
window.__analyzeAttachment = async (url) => {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const w = Math.min(32, bmp.width), h = Math.min(32, bmp.height);
  const d = ctx.getImageData(4, 4, w, h).data;
  const ch = [[], [], []];
  for (let i = 0; i < d.length; i += 4) { ch[0].push(d[i]); ch[1].push(d[i + 1]); ch[2].push(d[i + 2]); }
  const stat = (arr) => {
    const mean = arr.reduce((a,b)=>a+b,0) / arr.length;
    const sd = Math.sqrt(arr.reduce((a,b)=>a+(b-mean)**2,0) / arr.length);
    return { min: Math.min(...arr), max: Math.max(...arr), mean: +mean.toFixed(2), sd: +sd.toFixed(2) };
  };
  return { width: bmp.width, height: bmp.height, sample: w + "x" + h + "@4,4", r: stat(ch[0]), g: stat(ch[1]), b: stat(ch[2]) };
};
`;

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const browser = await launch({ width: 1440, height: 1000 });
const wait = (expr, opts = {}) =>
  Promise.race([
    browser.waitFor(expr, opts),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`waitFor 硬超时: ${String(expr).slice(0, 100)}`)), (opts.timeout ?? 10000) + 5000),
    ),
  ]);
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

try {
  await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "Phase 46 演示" });
  const cookie = await signin();
  noteId = await createNote(cookie);
  console.log("temp user:", DEMO_USER, "note:", noteId);

  await browser.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "nextjs-portal{display:none!important}"; document.head.appendChild(s); });`,
  });
  await browser.send("Network.enable");
  await browser.send("Network.setCookie", {
    name: "ll_session",
    value: cookie.slice("ll_session=".length),
    url: BASE,
    path: "/",
    httpOnly: true,
  });

  // goto 会丢掉页面注入的 helper,每次导航后都要重注
  const inject = () => browser.eval(HELPERS).catch(() => {});
  const openCanvas = async (id = noteId) => {
    await browser.goto(`${BASE}/note/new?edit=${id}`, { waitMs: 3000 });
    await wait(`!!document.querySelector('#editor-canvas-entry')`, { timeout: 20000 });
    await browser.click("#editor-canvas-entry");
    await wait(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 25000 });
    await wait(`!!document.querySelector('[data-slot="canvas-paper-texture"]')`, { timeout: 10000 });
    await sleep(1500);
    await inject();
  };

  /* ---------- 打开画板 ---------- */
  await openCanvas();

  const texture = await browser.eval(`(() => {
    const el = document.querySelector('[data-slot="canvas-paper-texture"]');
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      pointerEvents: s.pointerEvents,
      blend: s.mixBlendMode,
      opacity: s.opacity,
      bg: s.backgroundImage.slice(0, 48),
      size: s.backgroundSize,
      pos: s.backgroundPosition,
      z: s.zIndex,
      rect: (() => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })(),
    };
  })()`);
  console.log("texture:", JSON.stringify(texture));

  await browser.screenshot(`${OUT}/${TAG}-canvas-full.png`);

  // 空白画布区特写(左上 640×380 CSS,避开工具条)
  const canvasRect = await browser.rect('[aria-label="手绘画板"]');
  const closeRect = {
    left: canvasRect.left + 20,
    top: canvasRect.top + 20,
    w: Math.min(640, canvasRect.w - 40),
    h: Math.min(380, canvasRect.h - 40),
  };
  const closeData = await shotClip2x(browser, `${OUT}/${TAG}-canvas-closeup-2x.png`, closeRect);
  const closeSize = pngSize(Buffer.from(closeData, "base64"));

  // 同框对照:从面板头部纸面(画布上沿 - 110px)裁到画布内 220px,
  // 一条图里同时有 ll-paper 纸面与画布纸面。
  const sameFrame = {
    left: closeRect.left,
    top: canvasRect.top - 110,
    w: closeRect.w,
    h: 330,
  };
  const sameData = await shotClip2x(browser, `${OUT}/${TAG}-paper-vs-canvas-2x.png`, sameFrame);
  const sameSize = pngSize(Buffer.from(sameData, "base64"));

  // 量化对照:面板头部空白处(纯 ll-paper,避开标题与按钮)vs 空白画布。
  // 输出是 2x,所以 CSS→像素 ×2。
  const paperRect = await browser.rect('[role="dialog"] .ll-paper');
  const headerData = await shotClip2x(browser, `${OUT}/${TAG}-panel-paper-2x.png`, {
    left: paperRect.left + 300, top: paperRect.top + 10, w: 300, h: 26,
  });
  const paperBand = await browser.eval(`window.__imgStats(${JSON.stringify("data:image/png;base64," + headerData)})`);
  const canvasBand = await browser.eval(
    `window.__imgStats(${JSON.stringify("data:image/png;base64," + sameData)}, { x: 80, y: ${(110 + 20) * 2}, w: 720, h: 360 })`,
  );
  console.log("ll-paper header stats:", JSON.stringify(paperBand));
  console.log("canvas band stats:", JSON.stringify(canvasBand));
  const canvasStats = await browser.eval(`window.__imgStats(${JSON.stringify("data:image/png;base64," + closeData)})`);
  console.log("canvas closeup stats:", JSON.stringify(canvasStats));

  /* ---------- 绘制 + 导出 ---------- */
  const inkBefore = await browser.eval(`window.__inkPixels()`);
  await browser.eval(`window.__draw(${JSON.stringify([
    [canvasRect.x - 160, canvasRect.y - 40], [canvasRect.x - 70, canvasRect.y + 20],
    [canvasRect.x + 20, canvasRect.y - 30], [canvasRect.x + 120, canvasRect.y + 30],
  ])})`);
  await sleep(600);
  const inkAfter = await browser.eval(`window.__inkPixels()`);
  await browser.screenshot(`${OUT}/${TAG}-canvas-drawn.png`);
  check("纹理层不阻止绘制", inkAfter.ink > inkBefore.ink, `ink ${inkBefore.ink} -> ${inkAfter.ink}`);

  await browser.click("#canvas-save");
  await wait(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(800);
  const memo = await memos("GET", `/api/memos/${noteId}`);
  const atts = (memo.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
  check("画板保存产出 canvas.png", atts.length > 0, `attachments=${(memo.attachments ?? []).length}`);
  let exportStats = null;
  if (atts.length) {
    const attId = atts[atts.length - 1].name.split("/").pop();
    exportStats = await browser.eval(`window.__analyzeAttachment(${JSON.stringify(`/file/attachments/${attId}`)})`);
    console.log("export stats:", JSON.stringify(exportStats));
    check(
      "导出 PNG 不含纸纹(纸面均匀)",
      exportStats && exportStats.r.sd < 1.5 && exportStats.g.sd < 1.5 && exportStats.b.sd < 1.5,
      JSON.stringify(exportStats),
    );
    writeFileSync(`${OUT}/${TAG}-export-stats.json`, JSON.stringify(exportStats, null, 2));
    // 把导出图本身也存一份,便于肉眼确认「纹理不进导出」。
    const fileRes = await fetch(`${BASE}/file/attachments/${attId}`, { headers: { Cookie: cookie } });
    if (fileRes.ok) writeFileSync(`${OUT}/${TAG}-export.png`, Buffer.from(await fileRes.arrayBuffer()));
  }

  /* ---------- 首页纸卡对照 ---------- */
  await browser.goto(`${BASE}/`, { waitMs: 1800 });
  await inject();
  const cardRect = await browser.rect('a[aria-label="写一张新笔记"]');
  let siteStats = null;
  if (cardRect) {
    // 纸卡左侧空白段(避开文字/图标),取 260×120 CSS
    const r = { left: cardRect.left + 240, top: cardRect.top + 6, w: 260, h: 120 };
    const data = await shotClip2x(browser, `${OUT}/${TAG}-site-paper-2x.png`, r);
    siteStats = await browser.eval(`window.__imgStats(${JSON.stringify("data:image/png;base64," + data)})`);
    console.log("site paper stats:", JSON.stringify(siteStats));
  }
  check("站点纸卡对照截图存在", Boolean(cardRect), cardRect ? JSON.stringify(siteStats) : "no card");

  /* ---------- 深色系统 ---------- */
  await browser.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: "dark" }],
  });
  // 用一张新笔记(空白画布),避免把已保存的笔迹算进「纸色」统计。
  noteId2 = await createNote(cookie);
  await openCanvas(noteId2);
  await browser.screenshot(`${OUT}/${TAG}-canvas-dark-full.png`);
  const darkRect = await browser.rect('[aria-label="手绘画板"]');
  const darkData = await shotClip2x(browser, `${OUT}/${TAG}-canvas-dark-2x.png`, {
    left: darkRect.left + 20, top: darkRect.top + 20, w: Math.min(640, darkRect.w - 40), h: Math.min(380, darkRect.h - 40),
  });
  const darkStats = await browser.eval(`window.__imgStats(${JSON.stringify("data:image/png;base64," + darkData)})`);
  console.log("dark canvas stats:", JSON.stringify(darkStats));
  check("深色系统下画布纸仍浅色", darkStats && darkStats.mean > 200, JSON.stringify(darkStats));
  await browser.send("Emulation.setEmulatedMedia", { features: [] });

  /* ---------- 汇总 ---------- */
  const relevant = errors.filter((e) => !String(e).includes("unstable value `Date.now()`"));
  check("控制台无 error", relevant.length === 0, relevant.slice(0, 4).join(" | "));
  writeFileSync(
    `${OUT}/${TAG}-report.json`,
    JSON.stringify({
      tag: TAG,
      results,
      errors,
      relevantErrors: relevant,
      texture,
      closeup: { css: closeRect, png: closeSize, stats: canvasStats },
      sameFrame: { css: sameFrame, png: sameSize, paperBand, canvasBand },
      sitePaper: siteStats,
      dark: darkStats,
      exportStats,
      demoUser: DEMO_USER,
      noteId,
    }, null, 2),
  );
  console.log(`\n${TAG} done → ${OUT}/${TAG}-report.json`);
} finally {
  await browser.close();
  try {
    if (noteId) await memos("DELETE", `/api/memos/${noteId}`);
    if (noteId2) await memos("DELETE", `/api/memos/${noteId2}`);
  } catch (e) {
    console.error("cleanup memo failed:", e.message);
  }
  try {
    await memos("DELETE", `/api/users/${DEMO_USER}`);
  } catch (e) {
    console.error("cleanup user failed:", e.message);
  }
}