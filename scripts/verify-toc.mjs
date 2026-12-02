// 侧边索引验收:宽屏下目录可见、锚点 id 与正文 h2/h3 匹配、点击平滑滚动。
import { launch } from "./cdp.mjs";

const NOTE_ID = process.argv[2] ?? "kKgjMmxb8ZfZBq4Hf8Ak5F";
const URL = `http://localhost:3003/note/${NOTE_ID}`;

const browser = await launch({ width: 1440, height: 2400 });
const errors = [];
browser.on("Runtime.exceptionThrown", (p) =>
  errors.push("EXCEPTION " + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text)),
);
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

try {
  await browser.goto(URL, { waitMs: 3000 });

  const info = await browser.eval(`(() => {
    const nav = document.querySelector('nav[aria-label="本篇目录"]');
    const links = nav ? [...nav.querySelectorAll('a')] : [];
    const h2 = [...document.querySelectorAll('.ll-note-prose h2')];
    const h3 = [...document.querySelectorAll('.ll-note-prose h3')];
    const ids = [...h2, ...h3].map(e => e.id);
    return {
      navVisible: nav ? getComputedStyle(nav).display !== 'none' : false,
      linkCount: links.length,
      linkTexts: links.map(a => a.textContent.trim()),
      headingIds: ids,
      allMatch: links.every(a => ids.includes(a.getAttribute('href').slice(1))),
    };
  })()`);
  console.log("TOC", JSON.stringify(info));

  // 点击第一个目录项,确认滚动到了对应标题附近
  const clicked = await browser.eval(`(() => {
    const a = document.querySelector('nav[aria-label="本篇目录"] a');
    if (!a) return null;
    a.click();
    return a.getAttribute('href');
  })()`);
  console.log("clicked", clicked);
  await new Promise((r) => setTimeout(r, 800));
  const after = await browser.eval(`(() => {
    const target = document.querySelector('nav[aria-label="本篇目录"] a')?.getAttribute('href');
    if (!target) return null;
    const el = document.querySelector(target);
    return { target, top: el ? el.getBoundingClientRect().top : null };
  })()`);
  console.log("AFTER_SCROLL", JSON.stringify(after));

  await browser.screenshot("docs/spike-polish/note-toc.png");
  console.log("shot ok");
  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
} finally {
  await browser.close();
}
