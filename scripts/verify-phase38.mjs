// Phase 38 验收:画板纸纹 + typewriter 两处装饰位
// 产出 docs/phase38/shots/*.png 与 docs/phase38/shots/report.json
//
// 覆盖:
// 1) 画板:纹理层存在、pointer-events:none、绘制不受影响、exportPng 不含纹理
// 2) 首页空分册:typewriter 逐字打出(中文),结束后显示整句
// 3) 首页新建卡:宽屏轻提示 typewriter
// 4) prefers-reduced-motion:直接显示整句、光标动画关闭
// 5) 全站纸感对比截图
//
// 用法: BASE=http://localhost:3043 node scripts/verify-phase38.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3043").replace(/\/$/, "");
const OUT = "docs/phase38/shots";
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

const EMPTY_SPACE = "15c699c3-f844-4d91-a3ab-ad60e8abbde9"; // 「开发」,0 条笔记
const stamp = String(Date.now()).slice(-6);
const DEMO_USER = `p38demo${stamp}`;
const DEMO_PASS = `p38-demo-${stamp}`;
let noteId = null;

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
      content: "# 画板纸纹验收\n\n用于 Phase 38 截图:验证画布纸纹不拦绘制、不进导出。",
      visibility: "PRIVATE",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`create memo failed: ${res.status} ${JSON.stringify(json)}`);
  return json.note.id;
}

async function shotClip(c, path, rect) {
  const r = await c.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: rect.left, y: rect.top, width: rect.w, height: rect.h, scale: 2 },
    captureBeyondViewport: false,
  });
  writeFileSync(path, Buffer.from(r.data, "base64"));
}

const DRAW_HELPER = `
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
window.__analyzeAttachment = async (url) => {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  // 只取导出图左上角 32×32:导出会按内容 bounds + 24px padding 裁切,
  // 这块一定落在空白纸面上。若纸纹被烤进导出,整块纸面的方差会明显升高。
  const w = Math.min(32, bmp.width), h = Math.min(32, bmp.height);
  const d = ctx.getImageData(4, 4, w, h).data;
  const ch = [[], [], []];
  for (let i = 0; i < d.length; i += 4) { ch[0].push(d[i]); ch[1].push(d[i+1]); ch[2].push(d[i+2]); }
  const stat = (arr) => {
    const mean = arr.reduce((a,b)=>a+b,0) / arr.length;
    const sd = Math.sqrt(arr.reduce((a,b)=>a+(b-mean)**2,0) / arr.length);
    return { min: Math.min(...arr), max: Math.max(...arr), mean: +mean.toFixed(2), sd: +sd.toFixed(2) };
  };
  return { width: bmp.width, height: bmp.height, sample: w + "x" + h + "@4,4", r: stat(ch[0]), g: stat(ch[1]), b: stat(ch[2]) };
};
`;

const browser = await launch({ width: 1440, height: 1000 });
/** waitFor 的硬超时包装:CDP 的 Runtime.evaluate 在页面切换瞬间可能挂起,不能只靠内部轮询超时。 */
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
  await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "Phase 38 演示" });
  const cookie = await signin();
  noteId = await createNote(cookie);
  console.log("temp user:", DEMO_USER, "note:", noteId);

  // 隐藏 Next dev 左下角 issues 徽章,截图只留产品界面(徽章是 /note/new 预渲染
  // Date.now() 的开发期提示,生产构建已通过,见 FINDINGS)。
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

  const TYPE_STATE = `(() => {
    const r = document.querySelector('[data-slot="typewriter"]');
    const t = r?.querySelector('span[aria-hidden="true"]')?.textContent ?? "";
    const f = r?.querySelector('span.sr-only')?.textContent ?? "";
    return { text: t, len: t.length, final: f, finalLen: f.length };
  })()`;
  const WAIT_PARTIAL = `(() => { const s = ${TYPE_STATE}; return s.len >= 3 && s.len < s.finalLen; })()`;
  const WAIT_DONE = `(() => { const s = ${TYPE_STATE}; return s.finalLen > 0 && s.len === s.finalLen; })()`;

  /* ---------- 1. 空分册:typewriter ---------- */
  console.log("[1] 空分册 typewriter");
  await browser.goto(`${BASE}/?view=${EMPTY_SPACE}`, { waitMs: 300 });
  await wait(`!!document.querySelector('[data-slot="typewriter"]')`, { timeout: 15000 });
  await browser.waitFor(WAIT_PARTIAL, { timeout: 10000, interval: 50 });
  const typing = await browser.eval(TYPE_STATE);
  await browser.screenshot(`${OUT}/typewriter-empty-typing.png`);
  await browser.waitFor(WAIT_DONE, { timeout: 10000, interval: 100 });
  await wait(`!!document.querySelector('a[href*="note/new"] [data-ink-ready]')`, { timeout: 8000 }).catch(() => {});
  await sleep(500);
  await browser.screenshot(`${OUT}/typewriter-empty-done.png`);
  const done = await browser.eval(TYPE_STATE);
  check("空态 typewriter 逐字出现", typing.len > 0 && typing.len < done.finalLen, `typing=${typing.len}/${done.finalLen} done=${done.len}`);
  check("空态 typewriter 结束为整句", done.text.includes("还是空的"), done.text);
  const caretAnim = await browser.eval(`getComputedStyle(document.querySelector('[data-slot="typewriter-caret"]')).animationName`);
  check("typewriter 光标为手绘 caret", caretAnim !== "none", `animation=${caretAnim}`);

  /* ---------- 2. 新建卡:typewriter 轻提示 ---------- */
  console.log("[2] 新建卡 typewriter");
  await browser.goto(`${BASE}/`, { waitMs: 300 });
  await wait(`!!document.querySelector('[data-slot="typewriter"]')`, { timeout: 15000 });
  await browser.waitFor(WAIT_PARTIAL, { timeout: 10000, interval: 50 });
  const hintTyping = await browser.eval(TYPE_STATE);
  await browser.screenshot(`${OUT}/typewriter-newcard-typing.png`);
  await browser.waitFor(WAIT_DONE, { timeout: 10000, interval: 100 });
  await sleep(500);
  await browser.screenshot(`${OUT}/typewriter-newcard-done.png`);
  const hint = await browser.eval(TYPE_STATE);
  check("新建卡轻提示逐字出现", hintTyping.len > 0 && hintTyping.len < hint.finalLen, `typing=${hintTyping.len}/${hint.finalLen}`);
  check("新建卡轻提示 typewriter", hint.text.includes("从今天卡住我的一件事写起"), hint.text);

  /* ---------- 3. 画板纸纹 ---------- */
  console.log("[3] 画板纸纹");
  await browser.goto(`${BASE}/note/new?edit=${noteId}`, { waitMs: 3000 });
  await wait(`!!document.querySelector('#editor-canvas-entry')`, { timeout: 15000 });
  await browser.click("#editor-canvas-entry");
  await wait(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 20000 });
  await sleep(1200);
  await browser.eval(DRAW_HELPER);

  const texture = await browser.eval(`(() => {
    const el = document.querySelector('[data-slot="canvas-paper-texture"]');
    if (!el) return null;
    const s = getComputedStyle(el);
    return { pointerEvents: s.pointerEvents, blend: s.mixBlendMode, opacity: s.opacity, bg: s.backgroundImage.slice(0, 40), z: s.zIndex };
  })()`);
  check("画布纹理层存在且不拦指针", texture?.pointerEvents === "none", JSON.stringify(texture));
  check("画布纹理使用 vendored 纸纹变量", /data:image|url\(/.test(texture?.bg ?? ""), texture?.bg ?? "none");

  await browser.screenshot(`${OUT}/canvas-texture-full.png`);
  const canvasRect = await browser.rect('[aria-label="手绘画板"]');
  await shotClip(browser, `${OUT}/canvas-texture-closeup.png`, canvasRect);

  // 绘制不受影响:合成指针事件画一笔,比较画布上的墨色像素数
  const inkBefore = await browser.eval(`window.__inkPixels()`);
  await browser.eval(`window.__draw(${JSON.stringify([
    [canvasRect.x - 180, canvasRect.y - 40], [canvasRect.x - 90, canvasRect.y + 20],
    [canvasRect.x, canvasRect.y - 30], [canvasRect.x + 100, canvasRect.y + 30],
  ])})`);
  await sleep(600);
  const inkAfter = await browser.eval(`window.__inkPixels()`);
  await browser.screenshot(`${OUT}/canvas-texture-drawn.png`);
  check("纹理层不阻止绘制", inkAfter.ink > inkBefore.ink, `ink ${inkBefore.ink} -> ${inkAfter.ink}`);

  // 导出:保存到笔记,再取回附件分析(纹理不应进入 PNG 纸面)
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
      "导出 PNG 不含纸纹(纸面颜色均匀)",
      exportStats && exportStats.r.sd < 1.5 && exportStats.g.sd < 1.5 && exportStats.b.sd < 1.5,
      JSON.stringify(exportStats),
    );
    writeFileSync(`${OUT}/export-stats.json`, JSON.stringify(exportStats, null, 2));
  }

  // 与全站纸感对比:新建卡纸面特写
  await browser.goto(`${BASE}/`, { waitMs: 1600 });
  const cardRect = await browser.rect('a[aria-label="写一张新笔记"]');
  if (cardRect) await shotClip(browser, `${OUT}/site-paper-closeup.png`, cardRect);

  /* ---------- 4. reduced motion ---------- */
  console.log("[4] reduced motion");
  await browser.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await browser.goto(`${BASE}/?view=${EMPTY_SPACE}`, { waitMs: 300 });
  await wait(`!!document.querySelector('[data-slot="typewriter"]')`, { timeout: 15000 });
  await browser.waitFor(WAIT_DONE, { timeout: 10000, interval: 100 });
  await wait(`!!document.querySelector('a[href*="note/new"] [data-ink-ready]')`, { timeout: 8000 }).catch(() => {});
  // 等手绘按钮的 ink SVG 真正绘制完成(仅 data-ink-ready 时仍可能白字白底一帧)
  await sleep(1800);
  await browser.screenshot(`${OUT}/typewriter-reduced-motion.png`);
  const reduced = await browser.eval(`(() => {
    const root = document.querySelector('[data-slot="typewriter"]');
    const caret = document.querySelector('[data-slot="typewriter-caret"]');
    return {
      text: root?.querySelector('[aria-hidden="true"]')?.textContent ?? "",
      anim: caret ? getComputedStyle(caret).animationName : null,
      motion: getComputedStyle(document.documentElement).getPropertyValue("--ll-motion").trim(),
    };
  })()`);
  check("reduced-motion 直接显示整句", reduced.text.includes("还是空的"), reduced.text);
  check("reduced-motion 光标不闪", reduced.anim === "none", `animation=${reduced.anim} --ll-motion=${reduced.motion}`);
  await browser.send("Emulation.setEmulatedMedia", { features: [] });

  /* ---------- 5. 汇总 ---------- */
  const hydration = await browser.eval(`(window.__next_hydration_errors__ ?? []).length`).catch(() => 0);
  // /note/new 的 `Date.now()` 预渲染提示是 dev-only 的既有问题(生产 build 通过),
  // 与本阶段改动无关;从「无 error」断言里剔除,但原样写进 report。
  const relevant = errors.filter((e) => !String(e).includes("unstable value `Date.now()`"));
  check("控制台无 error", relevant.length === 0, relevant.slice(0, 4).join(" | "));
  writeFileSync(
    `${OUT}/report.json`,
    JSON.stringify({ results, errors, relevantErrors: relevant, hydration, exportStats, texture, demoUser: DEMO_USER, noteId }, null, 2),
  );
} finally {
  await browser.close();
  try {
    if (noteId) await memos("DELETE", `/api/memos/${noteId}`);
  } catch (e) {
    console.error("cleanup memo failed:", e.message);
  }
  try {
    await memos("DELETE", `/api/users/${DEMO_USER}`);
  } catch (e) {
    console.error("cleanup user failed:", e.message);
  }
}
