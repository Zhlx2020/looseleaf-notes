// Phase 39 交付截图 + 量测:宝丽来红图钉 / 照片 cover 裁剪 / lightbox 未裁剪原图。
// 用法:BASE=http://localhost:3044 node scripts/shot-phase39.mjs
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3044";
const OUT = "docs/phase39/shots";
const ID = process.env.NOTE_ID ?? readFileSync("scripts/seed-phase39-id.txt", "utf8").trim();

const c = await launch({ width: 1440, height: 1200, port: 9411 });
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
  await c.goto(`${BASE}/note/${ID}`, { waitMs: 2200 });
  await c.waitFor(`!!document.querySelector('[data-slot="polaroid-image"] img')`, { timeout: 20000 });
  await sleep(800);

  report.pins = await c.eval(`(() => {
    const pins=[...document.querySelectorAll('[data-slot="fastener"][data-kind="pin"]')];
    return pins.map(p=>{
      const r=p.getBoundingClientRect();
      const fills=[...p.querySelectorAll('[fill]')].map(el=>({attr:el.getAttribute('fill'),computed:getComputedStyle(el).fill}));
      const strokes=[...p.querySelectorAll('[stroke]')].map(el=>({attr:el.getAttribute('stroke'),computed:getComputedStyle(el).stroke}));
      return {count:1, box:[Math.round(r.width),Math.round(r.height)], centerX:Math.round(r.x+r.width/2), fills, strokes};
    });
  })()`);

  report.images = await c.eval(`[...document.querySelectorAll('[data-slot="polaroid-image"]')].map(f=>{
    const s=getComputedStyle(f);const img=f.querySelector('img');const is=getComputedStyle(img);
    const r=f.getBoundingClientRect();const ir=img.getBoundingClientRect();
    return {box:[Math.round(r.width),Math.round(r.height)],aspect:s.aspectRatio,maxH:s.maxHeight,
      imgFit:is.objectFit,natural:[img.naturalWidth,img.naturalHeight],
      imgBox:[Math.round(ir.width),Math.round(ir.height)],src:img.getAttribute('src')};
  })`);

  await c.eval(`window.scrollTo(0,0)`);
  await sleep(600);
  await c.screenshot(`${OUT}/0-page.png`);

  for (const [i, name] of ["1-polaroid-tall.png", "2-polaroid-wide.png"].entries()) {
    await c.eval(`(() => {
      const el = document.querySelectorAll('[data-slot="polaroid-image"]')[${i}];
      const r = el.getBoundingClientRect();
      const y = r.top + window.scrollY - (innerHeight - r.height) / 2;
      window.scrollTo(0, Math.max(0, y));
    })()`);
    await sleep(800);
    await c.screenshot(`${OUT}/${name}`);
  }

  // 点开第一张(竖图)→ lightbox 应为未裁剪原图
  const hit = await c.eval(`(() => {
    const el = document.querySelectorAll('[data-slot="polaroid-image"]')[0];
    const r = el.getBoundingClientRect();
    return {x:r.x+r.width/2, y:r.y+r.height/2};
  })()`);
  await c.clickAt(hit.x, hit.y);
  await c.waitFor(`!!document.querySelector('[role="dialog"][aria-modal="true"]')`, { timeout: 8000 });
  await sleep(700);
  report.lightbox = await c.eval(`(() => {
    const d=document.querySelector('[role="dialog"][aria-modal="true"]');
    const img=d.querySelector('img'); const s=getComputedStyle(img); const r=img.getBoundingClientRect();
    return {src:img.getAttribute('src'), natural:[img.naturalWidth,img.naturalHeight], fit:s.objectFit,
      box:[Math.round(r.width),Math.round(r.height)], maxH:s.maxHeight};
  })()`);
  await c.screenshot(`${OUT}/3-lightbox-tall.png`);

  // Esc 关闭,确认回到页面
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(500);
  report.lightboxClosed = await c.eval(`!document.querySelector('[role="dialog"][aria-modal="true"]')`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ id: ID, report, errors: errors.slice(0, 6), hydration }, null, 2));
process.exit(0);
