// Phase 49 验收:画板导出带纸纹
// 用法: BASE=http://localhost:3054 node scripts/verify-phase49.mjs
//       对照(改动前):BASE=http://localhost:3055 TAG=before node scripts/verify-phase49.mjs
//
// 产出 docs/phase49/shots/<TAG>-*.png 与 <TAG>-report.json
// 覆盖:
// 1) 屏幕空白画布的纹理统计(2x 特写)
// 2) 保存后笔记里的画板 PNG:纸面不再是纯色(sd > 0),与屏幕同源
// 3) 同一张纸的屏幕 vs 导出对照图(contact sheet)
// 4) 再编辑画板:场景仍能读出并渲染(矢量场景没被合成破坏)
// 5) 导出体积记录
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3054").replace(/\/$/, "");
const TAG = process.env.TAG ?? "after";
const OUT = "docs/phase49/shots";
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
const DEMO_USER = `p49demo${stamp}`;
const DEMO_PASS = `p49-demo-${stamp}`;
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
      content: "# 导出纸纹\n\nPhase 49:保存到笔记里的画板图应带纸纹。",
      visibility: "PRIVATE",
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`create memo failed: ${res.status} ${JSON.stringify(json)}`);
  return json.note.id;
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
// 截图/图片 dataURL → 指定裁剪区的 RGB 均值/标准差 + 亮度相邻像素平均绝对差。
// crop 用图片自身像素坐标;省略则统计整图。
window.__imgStats = async (dataUrl, crop) => {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const cr = crop ?? { x: 0, y: 0, w: cv.width, h: cv.height };
  const d = ctx.getImageData(cr.x, cr.y, cr.w, cr.h).data;
  const ch = [[], [], []];
  const lum = [];
  for (let i = 0; i < d.length; i += 4) {
    ch[0].push(d[i]); ch[1].push(d[i + 1]); ch[2].push(d[i + 2]);
    lum.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
  }
  const stat = (arr) => {
    let min = 255, max = 0, sum = 0;
    for (const v of arr) { if (v < min) min = v; if (v > max) max = v; sum += v; }
    const mean = sum / arr.length;
    let sq = 0;
    for (const v of arr) sq += (v - mean) ** 2;
    return { min, max, mean: +mean.toFixed(2), sd: +Math.sqrt(sq / arr.length).toFixed(2) };
  };
  const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
  let diff = 0, cnt = 0;
  for (let y = 0; y < cr.h; y++) {
    for (let x = 1; x < cr.w; x++) {
      const i = y * cr.w + x;
      diff += Math.abs(lum[i] - lum[i - 1]); cnt++;
    }
  }
  return {
    width: cr.w, height: cr.h,
    mean: +mean.toFixed(2),
    sd: +Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length).toFixed(3),
    grad: +(diff / cnt).toFixed(3),
    r: stat(ch[0]), g: stat(ch[1]), b: stat(ch[2]),
  };
};
window.__attachment = async (url) => {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob);
  return { size: blob.size, width: bmp.width, height: bmp.height };
};
// 屏幕特写 vs 导出图并排(同一高度),给 FINDINGS 做肉眼对照。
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

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const browser = await launch({ width: 1440, height: 1000, port: 9351 });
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
  await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "Phase 49 演示" });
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

  /* ---------- 1. 屏幕空白画布纹理 ---------- */
  await openCanvas();
  const canvasRect = await browser.rect('[aria-label="手绘画板"]');
  const screenCrop = {
    left: canvasRect.left + 20,
    top: canvasRect.top + 20,
    w: Math.min(420, canvasRect.w - 40),
    h: Math.min(180, canvasRect.h - 40),
  };
  const screenShot = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: screenCrop.left, y: screenCrop.top, width: screenCrop.w, height: screenCrop.h, scale: 1 },
    captureBeyondViewport: false,
  });
  writeFileSync(`${OUT}/${TAG}-screen-paper-2x.png`, Buffer.from(screenShot.data, "base64"));
  const screenUrl = "data:image/png;base64," + screenShot.data;
  const screenStats = await browser.eval(`window.__imgStats(${JSON.stringify(screenUrl)})`);
  console.log("screen paper stats:", JSON.stringify(screenStats));

  // 纹理层参数(确认与 p46 定版一致)
  const texture = await browser.eval(`(() => {
    const el = document.querySelector('[data-slot="canvas-paper-texture"]');
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      pointerEvents: s.pointerEvents, blend: s.mixBlendMode, opacity: s.opacity,
      size: s.backgroundSize,
      fibre: getComputedStyle(document.documentElement).getPropertyValue("--ll-tex-fibre").slice(0, 30),
    };
  })()`);
  console.log("texture layer:", JSON.stringify(texture));

  /* ---------- 2. 画几笔后保存 ---------- */
  const cx = canvasRect.left + canvasRect.w / 2;
  const cy = canvasRect.top + canvasRect.h / 2;
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 180, cy - 40], [cx - 90, cy + 30], [cx, cy - 30], [cx + 90, cy + 40], [cx + 180, cy - 20],
  ])})`);
  await sleep(500);
  await browser.eval(`window.__draw(${JSON.stringify([
    [cx - 120, cy + 70], [cx + 40, cy + 90], [cx + 150, cy + 60],
  ])})`);
  await sleep(600);
  await browser.screenshot(`${OUT}/${TAG}-canvas-drawn.png`);

  await browser.click("#canvas-save");
  await wait(`!document.querySelector('[aria-label="手绘画板"]')`, { timeout: 30000 });
  await sleep(1200);

  /* ---------- 3. 分析保存后的附件 ---------- */
  const memo = await memos("GET", `/api/memos/${noteId}`);
  const atts = (memo.attachments ?? []).filter((a) => a.filename.endsWith(".canvas.png"));
  check("画板保存产出 canvas.png", atts.length > 0, `attachments=${(memo.attachments ?? []).length}`);
  let exportStats = null;
  let exportInfo = null;
  let attId = null;
  if (atts.length) {
    attId = atts[atts.length - 1].name.split("/").pop();
    exportInfo = await browser.eval(`window.__attachment(${JSON.stringify(`/file/attachments/${attId}`)})`);
    console.log("export file:", JSON.stringify(exportInfo));
    // 左上角 36×36 输出像素:导出 padding 24 场景 px(=48 输出 px)内是纯纸面;
    // 起笔点恰好落在内容 bounds 角上,取样必须完全避开它(x ≤ 38 < 48-笔帽半径)。
    exportStats = await browser.eval(
      `window.__imgStats(${JSON.stringify(`/file/attachments/${attId}`)}, { x: 2, y: 2, w: 36, h: 36 })`,
    );
    const exportFull = await browser.eval(
      `window.__imgStats(${JSON.stringify(`/file/attachments/${attId}`)})`,
    );
    console.log("export full stats:", JSON.stringify(exportFull));
    console.log("export paper stats:", JSON.stringify(exportStats));

    const fileRes = await fetch(`${BASE}/file/attachments/${attId}`, { headers: { Cookie: cookie } });
    if (fileRes.ok) writeFileSync(`${OUT}/${TAG}-export.png`, Buffer.from(await fileRes.arrayBuffer()));
  }

  check(
    "导出 PNG 带纸纹(纸面不再纯平)",
    exportStats && (exportStats.r.sd >= 1 || exportStats.g.sd >= 1 || exportStats.b.sd >= 1),
    exportStats ? `paper sd=${exportStats.r.sd}/${exportStats.g.sd}/${exportStats.b.sd}` : "no export",
  );
  check(
    "纸纹强度与屏幕同量级(标准差不超过屏幕 2 倍)",
    exportStats && screenStats && exportStats.sd <= screenStats.sd * 2,
    exportStats && screenStats ? `export sd=${exportStats.sd} vs screen sd=${screenStats.sd}` : "n/a",
  );
  check(
    "导出纸面亮度接近屏幕(纹理只压暗不糊)",
    exportStats && exportStats.mean > 220 && exportStats.mean < 248,
    exportStats ? `export mean=${exportStats.mean} screen mean=${screenStats.mean}` : "no export",
  );

  /* ---------- 4. 屏幕 vs 导出对照图 ---------- */
  if (attId) {
    const sheet = await browser.eval(
      `window.__contactSheet(${JSON.stringify(screenUrl)}, ${JSON.stringify(`/file/attachments/${attId}`)}, 420)`,
    );
    writeFileSync(`${OUT}/${TAG}-screen-vs-export.png`, Buffer.from(String(sheet).split(",")[1], "base64"));
  }

  /* ---------- 5. 笔记页里的宝丽来图 ---------- */
  await browser.goto(`${BASE}/note/${noteId}`, { waitMs: 2500 });
  await inject();
  const imgSel = `img[src*="/file/attachments/"]`;
  const hasImg = await browser.eval(`!!document.querySelector(${JSON.stringify(imgSel)})`);
  check("笔记正文出现画板图", hasImg, imgSel);
  if (hasImg) {
    const r = await browser.rect(imgSel);
    await browser.send("Page.captureScreenshot", {
      format: "png",
      clip: { x: Math.max(0, r.left - 12), y: Math.max(0, r.top - 12), width: Math.min(r.w + 24, 1400), height: Math.min(r.h + 24, 1200), scale: 1 },
      captureBeyondViewport: false,
    }).then((shot) => writeFileSync(`${OUT}/${TAG}-note-polaroid-2x.png`, Buffer.from(shot.data, "base64")));
    const imgStats = await browser.eval(`window.__imgStats(${JSON.stringify(imgSel && `/file/attachments/${attId}`)})`);
    console.log("note image stats (full):", JSON.stringify(imgStats));
  }

  /* ---------- 6. 再编辑:场景没被破坏 ---------- */
  await openCanvas();
  const ink = await browser.eval(`window.__inkPixels()`);
  console.log("reopened canvas ink:", JSON.stringify(ink));
  check("再编辑画板:场景仍能读出并渲染", ink.ink > 0, `ink=${ink.ink}`);
  await browser.screenshot(`${OUT}/${TAG}-reopen.png`);

  /* ---------- 汇总 ---------- */
  const relevant = errors.filter((e) => !String(e).includes("unstable value `Date.now()`"));
  check("控制台无 error", relevant.length === 0, relevant.slice(0, 4).join(" | "));
  writeFileSync(
    `${OUT}/${TAG}-report.json`,
    JSON.stringify({
      tag: TAG,
      base: BASE,
      results,
      errors,
      relevantErrors: relevant,
      texture,
      screen: { css: screenCrop, stats: screenStats },
      export: { info: exportInfo, paper: exportStats },
      reopenedInk: ink,
      demoUser: DEMO_USER,
      noteId,
    }, null, 2),
  );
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
