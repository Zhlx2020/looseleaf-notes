// 探针:同一页面里对比 CSS 叠层 vs 离屏合成的纸纹强度。
// 用法: BASE=http://localhost:3054 node scripts/probe-texture.mjs
import { writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.env.BASE ?? "http://localhost:3054").replace(/\/$/, "");
const browser = await launch({ width: 1200, height: 800, port: 9352 });

const PROBE = `
(async () => {
  const style = getComputedStyle(document.documentElement);
  const vars = ["--ll-tex-fibre", "--ll-tex-relief", "--ll-tex-mottle", "--ll-tex-cloud"];
  const layers = [
    { v: "--ll-tex-fibre", tile: 200 },
    { v: "--ll-tex-relief", tile: 176 },
    { v: "--ll-tex-mottle", tile: 600 },
    { v: "--ll-tex-cloud", tile: 640 },
  ].map((l) => {
    const raw = style.getPropertyValue(l.v).trim();
    const m = /^url\\(\\s*(['"]?)(.*?)\\1\\s*\\)$/s.exec(raw);
    return { src: m ? m[2] : null, tile: l.tile };
  });
  const bmps = await Promise.all(layers.map(async (l) => {
    const b = await createImageBitmap(await (await fetch(l.src)).blob());
    return { w: b.width, h: b.height, bmp: b };
  }));

  const TILE = 400;
  const mk = () => {
    const c = document.createElement("canvas");
    c.width = TILE; c.height = TILE;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f8f5ee";
    ctx.fillRect(0, 0, TILE, TILE);
    return [c, ctx];
  };
  const stats = (c) => {
    const d = c.getContext("2d").getImageData(0, 0, TILE, TILE).data;
    let min = 255, max = 0, sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      min = Math.min(min, l); max = Math.max(max, l); sum += l; n++;
    }
    const mean = sum / n;
    let sq = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sq += (l - mean) ** 2;
    }
    return { min: Math.round(min), max: Math.round(max), mean: +mean.toFixed(1), sd: +Math.sqrt(sq / n).toFixed(2) };
  };

  const out = { tiles: layers.map((l, i) => ({ var: l.v, tile: l.tile, bmpW: bmps[i].w, bmpH: bmps[i].h })), variants: {} };

  // A:全部 4 层,整层一次 multiply @0.8(当前实现)
  {
    const [c, ctx] = mk();
    const scratch = document.createElement("canvas");
    scratch.width = TILE; scratch.height = TILE;
    const s = scratch.getContext("2d");
    for (let i = layers.length - 1; i >= 0; i--) {
      const p = s.createPattern(bmps[i].bmp, "repeat");
      p.setTransform(new DOMMatrix().scale(layers[i].tile / bmps[i].bmp.width));
      s.fillStyle = p;
      s.fillRect(0, 0, TILE, TILE);
    }
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.8;
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
    out.variants.A_scratch_once = stats(c);
    c.toDataURL && (out.imgA = c.toDataURL("image/png"));
  }

  // B:每层各自 multiply @0.8
  {
    const [c, ctx] = mk();
    for (let i = 0; i < layers.length; i++) {
      const p = ctx.createPattern(bmps[i].bmp, "repeat");
      p.setTransform(new DOMMatrix().scale(layers[i].tile / bmps[i].bmp.width));
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = p;
      ctx.fillRect(0, 0, TILE, TILE);
      ctx.restore();
    }
    out.variants.B_per_layer = stats(c);
    out.imgB = c.toDataURL("image/png");
  }

  // C:单层 mottle,一次 multiply(看是不是某一层的问题)
  {
    const [c, ctx] = mk();
    const p = ctx.createPattern(bmps[2].bmp, "repeat");
    p.setTransform(new DOMMatrix().scale(layers[2].tile / bmps[2].bmp.width));
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.restore();
    out.variants.C_mottle_only = stats(c);
  }

  // D:单层 cloud
  {
    const [c, ctx] = mk();
    const p = ctx.createPattern(bmps[3].bmp, "repeat");
    p.setTransform(new DOMMatrix().scale(layers[3].tile / bmps[3].bmp.width));
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.restore();
    out.variants.D_cloud_only = stats(c);
  }

  // E:单层 fibre
  {
    const [c, ctx] = mk();
    const p = ctx.createPattern(bmps[0].bmp, "repeat");
    p.setTransform(new DOMMatrix().scale(layers[0].tile / bmps[0].bmp.width));
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.restore();
    out.variants.E_fibre_only = stats(c);
  }

  // F:单层 relief
  {
    const [c, ctx] = mk();
    const p = ctx.createPattern(bmps[1].bmp, "repeat");
    p.setTransform(new DOMMatrix().scale(layers[1].tile / bmps[1].bmp.width));
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = p;
    ctx.fillRect(0, 0, TILE, TILE);
    ctx.restore();
    out.variants.F_relief_only = stats(c);
  }

  // CSS 参照:真实 DOM 叠层铺在纯色纸上,截图后量
  const div = document.createElement("div");
  div.style.cssText = "position:fixed;left:0;top:0;width:400px;height:400px;background-color:#f8f5ee;opacity:1;z-index:9999";
  const tex = document.createElement("div");
  tex.style.cssText = "position:absolute;inset:0;opacity:0.8;mix-blend-mode:multiply;" +
    "background-image:var(--ll-tex-fibre),var(--ll-tex-relief),var(--ll-tex-mottle),var(--ll-tex-cloud);" +
    "background-size:200px 200px,176px 176px,600px 600px,640px 640px;background-position:0 0,0 0,0 0,0 0;" +
    "background-repeat:repeat,repeat,repeat,repeat";
  div.appendChild(tex);
  document.body.appendChild(div);
  out.cssReady = true;
  window.__probe = out;
  window.__probeDiv = div;
  return out;
})()
`;

try {
  await browser.goto(`${BASE}/signin`, { waitMs: 2000 });
  const res = await browser.eval(PROBE);
  console.log(JSON.stringify(res.variants, null, 2));
  console.log("tiles:", JSON.stringify(res.tiles));
  // 截 CSS 叠层那一块(DPR=2 → 输出 800×800)作肉眼参照
  await sleep(300);
  const shot = await browser.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: 400, height: 400, scale: 1 },
    captureBeyondViewport: false,
  });
  writeFileSync("docs/phase49/shots/probe-css-ref.png", Buffer.from(shot.data, "base64"));
  await browser.eval(`(() => { window.__probeDiv?.remove(); return true; })()`);
} finally {
  await browser.close();
}
