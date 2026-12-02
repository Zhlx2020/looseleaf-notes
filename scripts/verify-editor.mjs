// 编辑器 / 新建入口 / 样张页验收。
import { launch } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 2400 });
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push("EXCEPTION " + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text)),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

try {
  // 1) 时间线:新建入口空白卡
  await browser.goto("http://localhost:3003/", { waitMs: 3000 });
  const timeline = await browser.eval(`(() => {
    const a = document.querySelector('a[aria-label="写一张新笔记"]');
    return {
      newCard: !!a,
      hasPencil: !!a?.querySelector('svg[data-icon="pencil"]'),
      text: a?.textContent?.trim(),
      href: a?.getAttribute('href'),
    };
  })()`);
  console.log("TIMELINE", JSON.stringify(timeline));
  await browser.screenshot("docs/spike-polish/timeline-new-entry.png");

  // 2) 编辑器(带示例):/note/new?sample=1
  await browser.goto("http://localhost:3003/note/new?sample=1", { waitMs: 3000 });
  const editor = await browser.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    const tabs = [...document.querySelectorAll('[data-slot="tabs-trigger"]')].map(t => t.textContent.trim());
    const saveBtn = document.querySelector('#editor-save');
    const imgBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('插图'));
    return {
      textarea: !!ta,
      hasSample: ta?.value?.includes('我的第一张'),
      placeholder: ta?.getAttribute('placeholder'),
      tabs,
      saveBtn: !!saveBtn,
      imgBtn: !!imgBtn,
    };
  })()`);
  console.log("EDITOR", JSON.stringify(editor));
  await browser.screenshot("docs/spike-polish/editor-write.png");

  // 切到预览,确认批注渲染
  await browser.eval(`(() => {
    const t = [...document.querySelectorAll('[data-slot="tabs-trigger"]')].find(x => x.textContent.trim() === '预览');
    t?.click();
  })()`);
  await new Promise((r) => setTimeout(r, 1200));
  const preview = await browser.eval(`(() => ({
    hasAnnot: !!document.querySelector('.ll-note-prose mark, .ll-note-prose [data-annotate]'),
    text: document.querySelector('.ll-note-prose')?.textContent?.slice(0, 80),
  }))()`);
  console.log("PREVIEW", JSON.stringify(preview));
  await browser.screenshot("docs/spike-polish/editor-preview.png");

  // 3) 样张页
  await browser.goto("http://localhost:3003/note/sample", { waitMs: 2500 });
  const sample = await browser.eval(`(() => ({
    title: document.querySelector('h1')?.textContent?.trim(),
    hasAnnot: !!document.querySelector('.ll-note-prose mark, .ll-note-prose [data-annotate]'),
    hasBack: !!document.querySelector('a[href="/"]'),
  }))()`);
  console.log("SAMPLE", JSON.stringify(sample));
  await browser.screenshot("docs/spike-polish/note-sample.png");

  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
} finally {
  await browser.close();
}
