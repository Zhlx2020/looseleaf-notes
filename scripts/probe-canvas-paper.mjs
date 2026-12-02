// 探针:量「画板纸纹」候选配置 vs「笔记页纸面」的观感。
// 用法: BASE=http://localhost:3061 node scripts/probe-canvas-paper.mjs
//
// 产出 docs/phase52/shots/probe-*.png 与控制台统计:
// - 每张纹理瓦片自身的 alpha / 亮度分布(判断纹理是否不透明)
// - 候选叠层的 mean / sd / grad / 暗像素占比(采样区避开任何标签)
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3061").replace(/\/$/, "");
const OUT = "docs/phase52/shots";
mkdirSync(OUT, { recursive: true });

const HELPERS = `
window.__imgStats = async (dataUrl, crop) => {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const cv = document.createElement("canvas");
  cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext("2d");
  ctx.drawImage(bmp, 0, 0);
  const cr = crop ?? { x: 0, y: 0, w: cv.width, h: cv.height };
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
  return {
    mean: +mean.toFixed(2),
    sd: +Math.sqrt(lum.reduce((a,b)=>a+(b-mean)**2,0)/lum.length).toFixed(3),
    grad: +(diff/cnt).toFixed(3),
    p01: pct(0.01), p05: pct(0.05), p50: pct(0.5),
    dark230Pct: +(lum.filter(v=>v<230).length/lum.length*100).toFixed(2),
    dark210Pct: +(lum.filter(v=>v<210).length/lum.length*100).toFixed(2),
  };
};
`;

const browser = await launch({ width: 1440, height: 1200, port: 9362 });
try {
  await browser.goto(`${BASE}/signin`, { waitMs: 2500 });
  await browser.eval(HELPERS);

  const tileStats = await browser.eval(`(async () => {
    const style = getComputedStyle(document.documentElement);
    const names = ["fibre","relief","mottle","cloud"];
    const out = [];
    for (const n of names) {
      const raw = style.getPropertyValue("--ll-tex-" + n).trim();
      const m = /^url\\(\\s*(['"]?)(.*?)\\1\\s*\\)$/s.exec(raw);
      if (!m) { out.push({ n, src: null }); continue; }
      const bmp = await createImageBitmap(await (await fetch(m[2])).blob());
      const cv = document.createElement("canvas");
      cv.width = bmp.width; cv.height = bmp.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(0,0,cv.width,cv.height).data;
      // 纹理叠到纸色 #f8f5ee 之后的实际观感
      const comp = document.createElement("canvas");
      comp.width = cv.width; comp.height = cv.height;
      const cctx = comp.getContext("2d");
      cctx.fillStyle = "#f8f5ee"; cctx.fillRect(0,0,cv.width,cv.height);
      cctx.drawImage(cv, 0, 0);
      const cd = cctx.getImageData(0,0,cv.width,cv.height).data;
      let a0 = 0, aSum = 0, n2 = 0, lSum = 0, lMin = 255, lMax = 0;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i+3];
        if (a === 0) a0++;
        aSum += a; n2++;
        const l = 0.2126*cd[i] + 0.7152*cd[i+1] + 0.0722*cd[i+2];
        lSum += l; if (l < lMin) lMin = l; if (l > lMax) lMax = l;
      }
      out.push({
        n, bmpW: bmp.width, bmpH: bmp.height,
        alpha0Pct: +(a0/n2*100).toFixed(2),
        alphaMean: +(aSum/n2).toFixed(2),
        overPaperLumMean: +(lSum/n2).toFixed(1),
        overPaperLumMin: +lMin.toFixed(1),
        overPaperLumMax: +lMax.toFixed(1),
      });
    }
    return out;
  })()`);
  console.log("=== 瓦片自身(叠到纸色 #f8f5ee 之后)===");
  console.log(JSON.stringify(tileStats, null, 2));

  const CANDIDATES = [
    { id: "A", label: "A 当前: fibre200/relief176/mottle600/cloud640 × multiply 0.8",
      layers: ["fibre:200","relief:176","mottle:600","cloud:640"], blend: "multiply", opacity: 0.8 },
    { id: "B", label: "B 笔记页纸面: fibre240/relief192/cloud720 × source-over 1",
      layers: ["fibre:240","relief:192","cloud:720"], blend: "normal", opacity: 1 },
    { id: "C", label: "C fibre240/relief192/cloud720 × multiply 0.45",
      layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 0.45 },
    { id: "D", label: "D fibre240/relief192/cloud720 × multiply 0.6",
      layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 0.6 },
    { id: "E", label: "E fibre240/relief192/cloud720 × multiply 0.7",
      layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 0.7 },
    { id: "F", label: "F fibre240/relief192/cloud720 × multiply 0.35",
      layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 0.35 },
  ];

  const SW = 300;
  await browser.eval(`(() => {
    const host = document.createElement("div");
    host.id = "__probeHost";
    host.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:#f8f5ee;padding:8px;display:flex;gap:8px;";
    const cands = ${JSON.stringify(CANDIDATES)};
    cands.forEach((c) => {
      const box = document.createElement("div");
      box.className = "__cand";
      box.dataset.id = c.id;
      box.style.cssText = "position:relative;width:${SW}px;height:${SW}px;background:#f8f5ee;overflow:hidden;";
      const tex = document.createElement("div");
      tex.className = "__tex";
      tex.style.cssText = "position:absolute;inset:0;pointer-events:none;" +
        "background-image:" + c.layers.map((l) => "var(--ll-tex-" + l.split(":")[0] + ")").join(",") + ";" +
        "background-size:" + c.layers.map((l) => l.split(":")[1] + "px " + l.split(":")[1] + "px").join(",") + ";" +
        "background-position:" + c.layers.map(() => "0 0").join(",") + ";" +
        "background-repeat:" + c.layers.map(() => "repeat").join(",") + ";" +
        "opacity:" + c.opacity + ";mix-blend-mode:" + c.blend + ";";
      box.appendChild(tex);
      host.appendChild(box);
    });
    document.body.appendChild(host);
    return true;
  })()`);
  await sleep(400);

  const stripW = SW * CANDIDATES.length + 8 * (CANDIDATES.length + 1);
  const strip = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: stripW, height: SW + 16, scale: 1 },
    captureBeyondViewport: true,
  });
  writeFileSync(`${OUT}/probe-strip.png`, Buffer.from(strip.data, "base64"));
  const stripUrl = "data:image/png;base64," + strip.data;

  console.log("=== 候选叠层统计(纯纸面区,采样避开一切标签)===");
  for (let i = 0; i < CANDIDATES.length; i++) {
    const c = CANDIDATES[i];
    const cssX = 8 + i * (SW + 8);
    const stats = await browser.eval(
      `window.__imgStats(${JSON.stringify(stripUrl)}, { x: ${cssX * 2}, y: ${8 * 2}, w: ${SW * 2}, h: ${SW * 2} })`,
    );
    console.log(c.label);
    console.log("   ", JSON.stringify(stats));
  }

  await browser.eval(`(() => { document.getElementById("__probeHost")?.remove(); return true; })()`);
} finally {
  await browser.close();
}
