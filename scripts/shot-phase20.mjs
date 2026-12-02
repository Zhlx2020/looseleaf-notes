// Phase 20 交付截图 + 量测:图片上限 / 内联标签 chip / 分享图 vs 屏幕。
// 用法:BASE=http://localhost:3026 node scripts/shot-phase20.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3026";
const OUT = "docs/phase20/shots";
const ID = process.env.NOTE_ID ?? readFileSync("scripts/seed-phase20-id.txt", "utf8").trim();

mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1440, height: 1200, port: 9410 });
const errors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const report = {};

try {
  // ---------- 详情页 ----------
  await c.goto(`${BASE}/note/${ID}`, { waitMs: 2000 });
  await c.waitFor(`!!document.querySelector('main article .ll-note-prose')`, { timeout: 20000 });

  report.inlineTags = await c.eval(`(() => {
    const links=[...document.querySelectorAll('.ll-note-prose a[data-tag]')];
    const s=(a)=>{const c=getComputedStyle(a);return {text:a.textContent.trim(),href:a.getAttribute('href'),color:c.color,weight:c.fontWeight,deco:c.textDecorationLine,thickness:c.textDecorationThickness}};
    return {count:links.length, items:links.map(s), top:[...document.querySelectorAll('.ll-note-tags a')].map(s)};
  })()`);

  report.images = await c.eval(`[...document.querySelectorAll('[data-slot="polaroid-image"]')].map(f=>{
    const s=getComputedStyle(f);const img=f.querySelector('img');const is=getComputedStyle(img);
    const r=f.getBoundingClientRect();const ir=img.getBoundingClientRect();
    return {box:[Math.round(r.width),Math.round(r.height)],aspect:s.aspectRatio,maxH:s.maxHeight,img:is.objectFit,natural:[img.naturalWidth,img.naturalHeight],imgBox:[Math.round(ir.width),Math.round(ir.height)]};
  })`);

  // 1) 内联标签 chip(详情页)
  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(700);
  await c.screenshot(`${OUT}/1-inline-tag-chip.png`);

  // 2) 图片尺寸上限(竖图 / 横图各一张,滚到元素居中)
  for (const [i, name] of ["2a-image-tall.png", "2b-image-wide.png"].entries()) {
    await c.eval(`(() => {
      const el = document.querySelectorAll('[data-slot="polaroid-image"]')[${i}];
      const y = el.getBoundingClientRect().top + window.scrollY - (innerHeight - el.getBoundingClientRect().height) / 2;
      window.scrollTo(0, Math.max(0, y));
    })()`);
    await sleep(900);
    await c.screenshot(`${OUT}/${name}`);
  }

  // 屏幕整页 + 纸面裁切(对照用:纸宽 768,与分享图同宽)
  await c.eval(`window.scrollTo(0,0)`);
  await sleep(700);
  const full = await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(`${OUT}/screen-full.png`, Buffer.from(full.data, "base64"));

  const paperRect = await c.eval(`(() => {
    window.scrollTo(0,0);
    const r = document.querySelector('main article').getBoundingClientRect();
    return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
  })()`);
  await sleep(400);
  const paper = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { ...paperRect, scale: 1 },
  });
  writeFileSync(`${OUT}/screen-paper.png`, Buffer.from(paper.data, "base64"));

  // ---------- 分享图(真实点击按钮 → 拦截 blob) ----------
  await c.eval(`(() => {
    const orig = URL.createObjectURL;
    URL.createObjectURL = (b) => { window.__shareBlob = b; return orig.call(URL, b); };
    HTMLAnchorElement.prototype.click = function () {};
  })()`);
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(600);
  const btn = await c.eval(`(() => {
    const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='分享图');
    if(!b) return null; const r=b.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2,disabled:b.disabled};
  })()`);
  if (!btn) throw new Error("找不到分享图按钮");
  await c.clickAt(btn.x, btn.y);
  await c.waitFor(`!!window.__shareBlob`, { timeout: 30000 });
  const blob = await c.eval(`(async () => {
    const b=window.__shareBlob; const buf=new Uint8Array(await b.arrayBuffer());
    let bin=""; const CH=0x8000;
    for(let i=0;i<buf.length;i+=CH) bin+=String.fromCharCode(...buf.subarray(i,i+CH));
    return {type:b.type,size:b.size,b64:btoa(bin)};
  })()`);
  writeFileSync(`${OUT}/share.png`, Buffer.from(blob.b64, "base64"));
  report.share = { type: blob.type, size: blob.size };

  // ---------- 编辑器预览(同一 NoteContent 管线) ----------
  await c.goto(`${BASE}/note/new?edit=${ID}`, { waitMs: 2500 });
  await c.waitFor(`!!document.querySelector('[role="tab"]')`, { timeout: 20000 }).catch(() => {});
  const readTab = await c.eval(`(() => {
    const tab=[...document.querySelectorAll('[role="tab"]')].find(t=>t.textContent.trim()==='阅读');
    if(!tab) return null; const r=tab.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  })()`);
  if (readTab) await c.clickAt(readTab.x, readTab.y);
  await sleep(1000);
  report.editorTags = await c.eval(`(() => {
    const links=[...document.querySelectorAll('[data-preview] a[data-tag]')];
    const a=links[0]; if(!a) return {count:0};
    const s=getComputedStyle(a);
    return {count:links.length, first:a.textContent.trim(), color:s.color, weight:s.fontWeight, deco:s.textDecorationLine};
  })()`);
  await c.screenshot(`${OUT}/3-editor-preview-tag.png`);

  // ---------- 分享图 vs 屏幕 对照 ----------
  const html = `<!doctype html><meta charset="utf-8">
<style>
  body { margin:0; padding:20px; background:#ede7d9; font-family:system-ui,"Microsoft YaHei",sans-serif; color:#292723; }
  .row { display:flex; gap:20px; align-items:flex-start; justify-content:center; }
  figure { margin:0; background:#faf6ec; padding:10px; box-shadow:0 1px 2px rgb(41 39 35 / 10%),0 12px 32px rgb(41 39 35 / 12%); }
  figcaption { margin-top:8px; font-size:14px; color:#5a554e; }
  img { display:block; width:540px; height:auto; }
</style>
<div class="row">
  <figure><img src="${pathToFileURL(`${OUT}/screen-paper.png`).href}"><figcaption>屏幕渲染(详情页纸面)</figcaption></figure>
  <figure><img src="${pathToFileURL(`${OUT}/share.png`).href}"><figcaption>分享图(同一篇)</figcaption></figure>
</div>`;
  writeFileSync(`${OUT}/_compare.html`, html);
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 1700, deviceScaleFactor: 2, mobile: false });
  await c.goto(pathToFileURL(`${OUT}/_compare.html`).href, { waitMs: 1200 });
  await c.screenshot(`${OUT}/4-share-vs-screen.png`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ id: ID, report, errors: errors.slice(0, 6), hydration }, null, 2));
process.exit(0);
