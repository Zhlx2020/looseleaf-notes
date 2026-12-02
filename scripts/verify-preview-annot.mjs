import { launch } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 2000 });
try {
  await browser.goto("http://localhost:3003/note/new?sample=1", { waitMs: 3000 });
  const rect = await browser.eval(`(() => {
    const trs = [...document.querySelectorAll('[data-slot="tabs-trigger"]')];
    const t = trs.find(x => x.textContent.trim() === '预览');
    const r = t.getBoundingClientRect();
    return { x: r.x + r.width/2, y: r.y + r.height/2 };
  })()`);
  await browser.clickAt(rect.x, rect.y);
  await new Promise((r2) => setTimeout(r2, 1500));

  const info = await browser.eval(`(() => {
    const prose = document.querySelector('.ll-note-prose');
    return {
      proseText: prose?.textContent?.slice(0, 60),
      hasHighlight: !!prose?.querySelector('[data-annotate="highlight"], mark'),
      hasCircle: !!prose?.querySelector('[data-annotate="circle"]'),
      hasStrike: !!prose?.querySelector('[data-annotate="strike-through"], s'),
      annotCount: prose?.querySelectorAll('[data-annotate]').length ?? 0,
    };
  })()`);
  console.log("PREVIEW_ANNOT", JSON.stringify(info));
  await browser.screenshot("docs/spike-polish/editor-preview.png");
} finally {
  await browser.close();
}
