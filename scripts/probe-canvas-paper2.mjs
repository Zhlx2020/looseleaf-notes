// 探针(第 2 轮):定「画板纸纹」的最终参数。
// 用法: BASE=http://localhost:3061 node scripts/probe-canvas-paper2.mjs
//
// - REF = 笔记页纸面的真实构成(globals.css .ll-paper::before:veil + fibre/relief/cloud + paper-light)
// - 候选 = 不同层组合 / 混合模式 / 不透明度
// - 每个候选下面压一条真实墨线(#2a2420,2px),检查纹理会不会吃掉笔迹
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
  };
};
`;

const CANDIDATES = [
  { id: "REF", label: "REF 笔记页纸面(veil+fibre/relief/cloud+paper-light)",
    kind: "note" },
  { id: "A", label: "A 当前 fibre200/relief176/mottle600/cloud640 × multiply 0.8",
    layers: ["fibre:200","relief:176","mottle:600","cloud:640"], blend: "multiply", opacity: 0.8 },
  { id: "G", label: "G fibre240/relief192/cloud720 × multiply 1.0",
    layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 1 },
  { id: "H", label: "H fibre240/relief192/cloud720 × multiply 0.85",
    layers: ["fibre:240","relief:192","cloud:720"], blend: "multiply", opacity: 0.85 },
  { id: "I", label: "I fibre240/relief192/cloud720 × source-over 1",
    layers: ["fibre:240","relief:192","cloud:720"], blend: "normal", opacity: 1 },
];

const browser = await launch({ width: 1440, height: 1200, port: 9363 });
try {
  await browser.goto(`${BASE}/signin`, { waitMs: 2500 });
  await browser.eval(HELPERS);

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
      // 墨线(模拟画板笔迹):2px 深墨
      const ink = document.createElement("div");
      ink.style.cssText = "position:absolute;left:16px;top:${SW - 60}px;width:${SW - 32}px;height:2px;background:#2a2420;";
      box.appendChild(ink);
      const tex = document.createElement("div");
      tex.className = "__tex";
      if (c.kind === "note") {
        // 笔记页纸面构成:globals.css .ll-paper::before
        tex.style.cssText = "position:absolute;inset:0;pointer-events:none;" +
          "--ll-tex-paper:var(--ll-tex-fibre),var(--ll-tex-relief),var(--ll-tex-cloud);" +
          "--ll-tex-paper-size:240px 240px,192px 192px,720px 720px;" +
          "background-color:var(--ll-stock, var(--ll-paper));" +
          "background-image:linear-gradient(color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent), color-mix(in srgb, var(--ll-stock, var(--ll-paper)) var(--ll-veil, 0%), transparent)), var(--ll-tex-paper, var(--ll-tex-fibre), var(--ll-tex-relief), var(--ll-tex-cloud)), var(--ll-paper-light);" +
          "background-size:100% 100%, var(--ll-tex-paper-size, 240px 240px, 192px 192px, 720px 720px), 100% 100%;" +
          "background-position:0 0, var(--ll-tex-paper-pos, 0 0, 0 0, 0 0), 0 0;";
      } else {
        tex.style.cssText = "position:absolute;inset:0;pointer-events:none;" +
          "background-image:" + c.layers.map((l) => "var(--ll-tex-" + l.split(":")[0] + ")").join(",") + ";" +
          "background-size:" + c.layers.map((l) => l.split(":")[1] + "px " + l.split(":")[1] + "px").join(",") + ";" +
          "background-position:" + c.layers.map(() => "0 0").join(",") + ";" +
          "background-repeat:" + c.layers.map(() => "repeat").join(",") + ";" +
          "opacity:" + c.opacity + ";mix-blend-mode:" + c.blend + ";";
      }
      box.appendChild(tex);
      host.appendChild(box);
    });
    document.body.appendChild(host);
    return true;
  })()`);
  await sleep(500);

  const stripW = SW * CANDIDATES.length + 8 * (CANDIDATES.length + 1);
  const strip = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: stripW, height: SW + 16, scale: 1 },
    captureBeyondViewport: true,
  });
  writeFileSync(`${OUT}/probe-strip2.png`, Buffer.from(strip.data, "base64"));
  const stripUrl = "data:image/png;base64," + strip.data;

  console.log("=== 候选统计(纸面区)===");
  for (let i = 0; i < CANDIDATES.length; i++) {
    const c = CANDIDATES[i];
    const cssX = 8 + i * (SW + 8);
    const paper = await browser.eval(
      `window.__imgStats(${JSON.stringify(stripUrl)}, { x: ${cssX * 2}, y: ${8 * 2}, w: ${SW * 2}, h: ${(SW - 80) * 2} })`,
    );
    console.log(c.label);
    console.log("   paper :", JSON.stringify(paper));
  }

  // 墨线区单独放大(每格底部 60px),看纹理是否吃掉笔迹
  for (let i = 0; i < CANDIDATES.length; i++) {
    const c = CANDIDATES[i];
    const cssX = 8 + i * (SW + 8);
    const shot = await browser.send("Page.captureScreenshot", {
      format: "png",
      clip: { x: cssX, y: 8 + SW - 70, width: SW, height: 30, scale: 2 },
      captureBeyondViewport: true,
    });
    writeFileSync(`${OUT}/probe-ink-${c.id}.png`, Buffer.from(shot.data, "base64"));
    const ink = await browser.eval(`window.__imgStats(${JSON.stringify("data:image/png;base64," + shot.data)})`);
    console.log(c.label, " inkRow:", JSON.stringify(ink));
  }

  await browser.eval(`(() => { document.getElementById("__probeHost")?.remove(); return true; })()`);
} finally {
  await browser.close();
}
