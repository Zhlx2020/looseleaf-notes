// Phase 52 验收:画板纸纹回到笔记页纸面观感(去 mottle 黑褐斑点)。
// 用法: BASE=http://localhost:3061 TAG=after node scripts/verify-phase52.mjs
//       对照(改动前):BASE=http://localhost:3061 TAG=before node scripts/verify-phase52.mjs
//
// 产出 docs/phase52/shots/<TAG>-*.png 与 <TAG>-report.json:
// 1) 画板全貌 + 2x 特写(纸面观感)
// 2) 笔记页纸面参照(globals.css .ll-paper::before 的原样构成)
// 3) 画几笔 → 保存 → 取回 canvas.png,量导出纸面,并与屏幕纸面并排对照
// 4) 纹理**尺度**一致性(导出图按导出倍率铺瓦片,颗粒尺度应与屏幕一致)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3061").replace(/\/$/, "");
const TAG = process.env.TAG ?? "after";
const OUT = "docs/phase52/shots";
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
const DEMO_USER = `p52demo${stamp}`;
const DEMO_PASS = `p52-demo-${stamp}`;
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
      content: "# 画板纸纹\n\nPhase 52:画板纸面应与笔记页一致,无黑褐斑点。",
      visibility: "PRIVATE",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`create memo failed: ${res.status} ${JSON.stringify(json)}`);
  return json.note.id;
}

const HELPERS = `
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
window.__imgStats = async (dataUrl, crop) => {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const cr = crop ?? { x: 0, y: 0, w: cv.width, h: cv.height };
  const dpr = cr.dpr ?? 2;              // 采样区图像像素 / CSS px
  const d = ctx.getImageData(cr.x, cr.y, cr.w, cr.h).data;
  const lum = [];
  for (let i = 0; i < d.length; i += 4) lum.push(0.2126*d[i] + 0.7152*d[i+1] + 0.0722*d[i+2]);
  const mean = lum.reduce((a,b)=>a+b,0)/lum.length;
  let diff = 0, cnt = 0;
  for (let y = 0; y < cr.h; y++) for (let x = 1; x < cr.w; x++) {
    const i = y*cr.w+x; diff += Math.abs(lum[i]-lum[i-1]); cnt++;
  }
  const sorted = [...lum].sort((a,b)=>a-b);
  const pct = (p) => +sorted[Math.floor(sorted.length*p)].toFixed(1);
  // 纹理颗粒尺度:高通(去局部均值)后数符号变化 → 每 100 CSS px 的特征数
  const win = Math.max(4, Math.round(cr.w / 24));
  let flips = 0, prev = 0, started = false;
  for (let y = 0; y < cr.h; y++) {
    for (let x = 0; x < cr.w; x++) {
      let s = 0, n = 0;
      for (let k = Math.max(0, x-win); k <= Math.min(cr.w-1, x+win); k++) { s += lum[y*cr.w+k]; n++; }
      const hpv = lum[y*cr.w+x] - s/n;
      if (!started) { prev = hpv; started = true; continue; }
      if ((prev < 0 && hpv >= 0) || (prev >= 0 && hpv < 0)) flips++;
      prev = hpv;
    }
  }
  const rows = Math.max(1, cr.h);
  const featuresPer100CssPx = (flips / rows) / (cr.w / dpr) * 100;
  // 低频剖面:把区域按 B×B 设备 px 分块平均 → 细颗粒被抹平,
  // 剩下的就是「斑块感」。B 越大越只看得见大尺度灰斑(mottle 那种)。
  const lowSdAt = (B) => {
    const bw = Math.max(1, Math.floor(cr.w / B)), bh = Math.max(1, Math.floor(cr.h / B));
    const blocks = [];
    for (let by = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++) {
        let s = 0;
        for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) s += lum[(by * B + y) * cr.w + (bx * B + x)];
        blocks.push(s / (B * B));
      }
    }
    const bm = blocks.reduce((a, b) => a + b, 0) / blocks.length;
    return +Math.sqrt(blocks.reduce((a, b) => a + (b - bm) ** 2, 0) / blocks.length).toFixed(3);
  };
  return {
    width: cr.w, height: cr.h, dpr,
    mean: +mean.toFixed(2),
    sd: +Math.sqrt(lum.reduce((a,b)=>a+(b-mean)**2,0)/lum.length).toFixed(3),
    grad: +(diff/cnt).toFixed(3),
    p01: pct(0.01), p05: pct(0.05), p50: pct(0.5),
    dark230Pct: +(lum.filter(v=>v<230).length/lum.length*100).toFixed(2),
    dark210Pct: +(lum.filter(v=>v<210).length/lum.length*100).toFixed(2),
    featuresPer100CssPx: +featuresPer100CssPx.toFixed(1),
    lowSd16: lowSdAt(16),
    lowSd48: lowSdAt(48),
    lowSd96: lowSdAt(96),
    lowSd144: lowSdAt(144),
  };
};
// 笔记页纸面参照:globals.css .ll-paper::before 的原样构成(尺寸与画板纸面一致,便于逐项比)
window.__notePaperRef = (w, h) => {
  const el = document.createElement("div");
  el.id = "__paperRef";
  el.style.cssText = "position:fixed;left:0;top:0;z-index:99999;width:" + w + "px;height:" + h + "px;pointer-events:none;" +
    "background-color:var(--ll-stock, var(--ll-paper));" +
    "background-image:linear-gradient(color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent), color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent)), var(--ll-tex-paper, var(--ll-tex-fibre), var(--ll-tex-relief), var(--ll-tex-cloud)), var(--ll-paper-light);" +
    "background-size:100% 100%, var(--ll-tex-paper-size, 240px 240px, 192px 192px, 720px 720px), 100% 100%;" +
    "background-position:0 0, var(--ll-tex-paper-pos, 0 0, 0 0, 0 0), 0 0;";
  document.body.appendChild(el);
  return true;
};
window.__removePaperRef = () => { document.getElementById("__paperRef")?.remove(); return true; };
window.__contactSheet = async (aUrl, bUrl, height = 480) => {
  const load = async (u) => createImageBitmap(await (await fetch(u)).blob());
  const [a, b] = await Promise.all([load(aUrl), load(bUrl)]);
  const aw = Math.round(a.width * height / a.height);
  const bw = Math.round(b.width * height / b.height);
  const cv = document.createElement("canvas");
  cv.width = aw + bw + 24; cv.height = height + 24;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#ede7d9"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(a, 0, 12, aw, height);
  ctx.drawImage(b, aw + 24, 12, bw, height);
  return cv.toDataURL("image/png");
};
`;

const browser = await launch({ width: 1440, height: 1000, port: 9364 });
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

const report = { tag: TAG, base: BASE, results: [], errors: [] };
try {
  await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "Phase 52 演示" });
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

  const inject = () => browser.eval(HELPERS).catch(() => {});
  const openCanvas = async () => {
    await browser.goto(`${BASE}/note/new?edit=${noteId}`, { waitMs: 3000 });
    await wait(`!!document.querySelector('#editor-canvas-entry')`, { timeout: 20000 });
    await browser.click("#editor-canvas-entry");
    await wait(`!!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 25000 });
    await wait(`!!document.querySelector('[data-slot="canvas-paper-texture"]')`, { timeout: 10000 });
    await sleep(1500);
    await inject();
  };

  /* ---------- 1. 打开画板 ---------- */
  await openCanvas();
  const canvasRect = await browser.rect('[aria-label="手绘画板"]');
  const texture = await browser.eval(`(() => {
    const el = document.querySelector('[data-slot="canvas-paper-texture"]');
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      pointerEvents: s.pointerEvents, blend: s.mixBlendMode, opacity: s.opacity,
      backgroundImage: s.backgroundImage.slice(0, 200),
      size: s.backgroundSize,
      layers: s.backgroundImage.split(",").length,
    };
  })()`);
  console.log("texture layer:", JSON.stringify(texture));
  report.texture = texture;

  /* ---------- 2. 屏幕:全貌 + 2x 特写 ---------- */
  await browser.screenshot(`${OUT}/${TAG}-screen-full.png`);
  // 画板纸面区域(纹理叠层覆盖的那块 = 整张画布)
  const texRect = await browser.rect('[data-slot="canvas-paper-texture"]');
  const paperCrop = {
    left: texRect.left + 24,
    top: texRect.top + 24,
    w: Math.min(360, texRect.w - 48),
    h: Math.min(180, texRect.h - 48),
  };
  const closeup = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: paperCrop.left, y: paperCrop.top, width: paperCrop.w, height: paperCrop.h, scale: 1 },
    captureBeyondViewport: false,
  });
  writeFileSync(`${OUT}/${TAG}-screen-closeup-2x.png`, Buffer.from(closeup.data, "base64"));
  const closeupUrl = "data:image/png;base64," + closeup.data;
  const screenStats = await browser.eval(`window.__imgStats(${JSON.stringify(closeupUrl)})`);
  console.log("screen closeup stats:", JSON.stringify(screenStats));

  // 整块画布纸面(斑块是大尺度的,只看 360×180 的角落看不出来)
  const wholeShot = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: texRect.left, y: texRect.top, width: texRect.w, height: texRect.h, scale: 1 },
    captureBeyondViewport: false,
  });
  writeFileSync(`${OUT}/${TAG}-screen-paper-whole-2x.png`, Buffer.from(wholeShot.data, "base64"));
  const wholeUrl = "data:image/png;base64," + wholeShot.data;
  const wholeStats = await browser.eval(`window.__imgStats(${JSON.stringify(wholeUrl)})`);
  console.log("screen whole-paper stats:", JSON.stringify(wholeStats));

  /* ---------- 3. 笔记页纸面参照(同尺寸) ---------- */
  await browser.eval(`window.__notePaperRef(${Math.round(texRect.w)}, ${Math.round(texRect.h)})`);
  await sleep(300);
  const refShot = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: texRect.w, height: texRect.h, scale: 1 },
    captureBeyondViewport: true,
  });
  writeFileSync(`${OUT}/${TAG}-notepaper-ref-2x.png`, Buffer.from(refShot.data, "base64"));
  const refUrl = "data:image/png;base64," + refShot.data;
  const refStats = await browser.eval(`window.__imgStats(${JSON.stringify(refUrl)})`);
  console.log("note page paper stats:", JSON.stringify(refStats));
  await browser.eval(`window.__removePaperRef()`);

  /* ---------- 4. 画几笔 → 保存 ---------- */
  const cx = canvasRect.left + canvasRect.w / 2;
  const cy = canvasRect.top + canvasRect.h / 2;
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 180, cy - 40], [cx - 90, cy + 30], [cx, cy - 30], [cx + 90, cy + 40], [cx + 180, cy - 20],
  ])})`);
  await sleep(400);
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 120, cy + 70], [cx + 40, cy + 90], [cx + 150, cy + 60],
  ])})`);
  await sleep(500);
  await browser.screenshot(`${OUT}/${TAG}-canvas-drawn.png`);

  await browser.click("#canvas-save");
  await wait(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(1200);

  /* ---------- 5. 导出 PNG ---------- */
  const memo = await memos("GET", `/api/memos/${noteId}`);
  const atts = (memo.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
  check("画板保存产出 canvas.png", atts.length > 0, `attachments=${(memo.attachments ?? []).length}`);
  let exportStats = null;
  let attId = null;
  if (atts.length) {
    attId = atts[atts.length - 1].name.split("/").pop();
    const fileRes = await fetch(`${BASE}/file/attachments/${attId}`, { headers: { Cookie: cookie } });
    if (fileRes.ok) writeFileSync(`${OUT}/${TAG}-export.png`, Buffer.from(await fileRes.arrayBuffer()));
    const info = await browser.eval(`window.__imgStats(${JSON.stringify(`/file/attachments/${attId}`)})`);
    console.log("export info:", JSON.stringify(info));
    report.export = info;

    // 纸面取样:导出图顶部那条「padding 纸带」(内容 bounds 上方 24 场景 px = 48 输出 px)
    // —— 整条都是纸,没有被笔迹污染,可以和屏幕纸面直接比。
    exportStats = await browser.eval(
      `window.__imgStats(${JSON.stringify(`/file/attachments/${attId}`)}, { x: 4, y: 4, w: ${info.width - 8}, h: 36, dpr: 2 })`,
    );
    console.log("export paper stats:", JSON.stringify(exportStats));

    // 导出图的「颗粒尺度」:导出位图是 2x,纹理按 2x 铺 → 换算回 CSS px
    const exportGrain = exportStats.featuresPer100CssPx;
    const screenGrain = screenStats.featuresPer100CssPx;
    console.log("grain features/100csspx: export", exportGrain, "screen", screenGrain);
    report.grain = { export: exportGrain, screen: screenGrain };
    check(
      "导出纹理颗粒尺度与屏幕一致(±40%)",
      Math.abs(exportGrain - screenGrain) <= Math.max(1.2, screenGrain * 0.4),
      `export=${exportGrain} screen=${screenGrain}`,
    );
    check(
      "导出纸面亮度与屏幕接近(±6)",
      exportStats && screenStats && Math.abs(exportStats.mean - screenStats.mean) <= 6,
      exportStats ? `export mean=${exportStats.mean} screen mean=${screenStats.mean}` : "no export",
    );
    check(
      "导出纸面不是纯平(带纸纹)",
      exportStats && exportStats.sd >= 0.8,
      exportStats ? `export sd=${exportStats.sd}` : "no export",
    );
    check(
      "导出纸面观感与屏幕一致(低频强度 ≤ 屏幕 ×1.35+0.3)",
      exportStats && exportStats.lowSd16 <= screenStats.lowSd16 * 1.35 + 0.3,
      exportStats ? `export lowSd16=${exportStats.lowSd16} screen=${screenStats.lowSd16}` : "no export",
    );

    // 并排对照:屏幕特写 vs 导出
    const sheet = await browser.eval(
      `window.__contactSheet(${JSON.stringify(closeupUrl)}, ${JSON.stringify(`/file/attachments/${attId}`)}, 420)`,
    );
    writeFileSync(`${OUT}/${TAG}-screen-vs-export.png`, Buffer.from(String(sheet).split(",")[1], "base64"));
  }

  /* ---------- 6. 再编辑:纸纹合成没破坏矢量场景 ---------- */
  await openCanvas();
  const ink = await browser.eval(`window.__inkPixels()`);
  console.log("reopened canvas ink:", JSON.stringify(ink));
  check("再编辑画板:场景仍能读出并渲染(合成没吃掉场景块)", ink.ink > 0, `ink=${ink.ink}`);
  await browser.screenshot(`${OUT}/${TAG}-reopen.png`);
  report.reopenedInk = ink;

  /* ---------- 7. 与笔记页纸面的观感对照 ---------- */
  check(
    "屏幕纸面(整块)与笔记页纸面观感一致(mean 差 ≤ 3)",
    Math.abs(wholeStats.mean - refStats.mean) <= 3,
    `whole mean=${wholeStats.mean}/sd=${wholeStats.sd} vs note mean=${refStats.mean}/sd=${refStats.sd}`,
  );
  check(
    "画板纸面无黑褐大斑点(大尺度低频强度不高于笔记页纸面)",
    wholeStats.lowSd96 <= refStats.lowSd96 * 1.05 + 0.15 && wholeStats.lowSd144 <= refStats.lowSd144 * 1.05 + 0.15,
    `whole lowSd96/144=${wholeStats.lowSd96}/${wholeStats.lowSd144} vs note=${refStats.lowSd96}/${refStats.lowSd144}`,
  );
  check(
    "画板纸面仍有细腻纸感(sd ≥ 3)",
    wholeStats.sd >= 3 && screenStats.sd >= 3,
    `whole sd=${wholeStats.sd} closeup sd=${screenStats.sd} grad=${screenStats.grad}`,
  );
  check(
    "纹理层不拦绘制(mix-blend-mode 仍是 multiply)",
    texture && texture.blend === "multiply" && texture.pointerEvents === "none",
    JSON.stringify({ blend: texture?.blend, pe: texture?.pointerEvents }),
  );

  const relevant = errors.filter((e) => !String(e).includes("unstable value `Date.now()`"));
  check("控制台无 error", relevant.length === 0, relevant.slice(0, 4).join(" | "));

  report.results = results;
  report.errors = errors;
  report.relevantErrors = relevant;
  report.screen = { css: paperCrop, closeup: screenStats, whole: wholeStats };
  report.notePaperRef = refStats;
  report.demoUser = DEMO_USER;
  report.noteId = noteId;
  writeFileSync(`${OUT}/${TAG}-report.json`, JSON.stringify(report, null, 2));
  console.log(`\n${TAG} done → ${OUT}/${TAG}-report.json`);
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
