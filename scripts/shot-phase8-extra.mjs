// 补拍截图:手绘图钉特写、深色模式写模式、overlay 遮蔽特写。
// 用法: node scripts/shot-phase8-extra.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3008";
const c = await launch({ width: 1440, height: 1000 });

try {
  // 1) 手绘图钉特写(时间线 hover 态)
  await c.goto(`${BASE}/?view=all`, { waitMs: 2500 });
  await c.eval(`
    (() => {
      const btn = document.querySelector('button[aria-label="置顶"], button[aria-label="取消置顶"]');
      if (btn) btn.closest('article')?.scrollIntoView({ block: 'center' });
    })()
  `);
  await sleep(400);
  await c.screenshot("docs/phase8/shots/7-pin-svg.png");

  // 2) overlay 遮蔽特写:源码带批注,截图写模式左栏(标签被纸色盖住)
  await c.goto(`${BASE}/note/new`, { waitMs: 2500 });
  await c.eval(`
    (() => {
      const ta = document.querySelector('textarea[aria-label="笔记正文"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '点选这段<span data-annot="highlight">高亮的文字</span>看看,<s>删除的这半句</s>也盖住了。');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()
  `);
  await sleep(800);
  await c.screenshot("docs/phase8/shots/8-overlay-shield.png");

  // 3) 深色模式写模式:CDP 强制 prefers-color-scheme dark
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await sleep(600);
  await c.eval(`
    (() => {
      const ta = document.querySelector('textarea[aria-label="笔记正文"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '# 深色模式\\n\\n桌面是深色,纸还是浅色。<span data-annot="circle">圈住这句</span>。');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()
  `);
  await sleep(800);
  await c.screenshot("docs/phase8/shots/9-editor-dark.png");
} finally {
  await c.close();
}
console.log("extra shots done");
