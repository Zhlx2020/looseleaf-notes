// 纸纹/桌纹注入验收:确认 layout 注入的 textureCssVars() 让 --ll-tex-* 从 none 变 data: URI,
// 桌面出现亚麻纹理(ll-desk 的 --ll-tex-linen)、Paper 出现纤维纹理(ll-tooth-* 的 --ll-tex-fibre)。
import { launch } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 1800 });
try {
  await browser.goto("http://localhost:3013/", { waitMs: 4000 });

  const home = await browser.eval(`(() => {
    const root = getComputedStyle(document.documentElement);
    const desk = document.querySelector('.ll-desk, [class*="ll-desk"]');
    const deskEl = desk ?? document.querySelector('main') ?? document.body;
    const deskStyle = getComputedStyle(deskEl);
    return {
      texLinen: root.getPropertyValue('--ll-tex-linen').trim().slice(0, 40),
      texFibre: root.getPropertyValue('--ll-tex-fibre').trim().slice(0, 40),
      texRelief: root.getPropertyValue('--ll-tex-relief').trim().slice(0, 40),
      deskBgImage: deskStyle.backgroundImage.slice(0, 100),
      deskBgSize: deskStyle.backgroundSize,
      papers: [...document.querySelectorAll('[class*="ll-paper"]')].slice(0, 6).map((p) => {
        const s = getComputedStyle(p);
        const before = getComputedStyle(p, '::before');
        return {
          cls: (p.className || '').toString().slice(0, 70),
          tooth: (p.className || '').toString().match(/ll-tooth-[a-z]+/)?.[0] ?? null,
          texPaper: s.getPropertyValue('--ll-tex-paper').trim().slice(0, 50),
          beforeBg: before.backgroundImage.slice(0, 90),
          beforeSize: before.backgroundSize,
        };
      }),
    };
  })()`);
  console.log("HOME", JSON.stringify(home, null, 2));
  await browser.screenshot("docs/phase13a/shots/4-home-texture.png");

  // 笔记详情页:纸面纤维纹理
  await browser.goto("http://localhost:3013/note/sample", { waitMs: 4000 });
  const note = await browser.eval(`(() => {
    const papers = [...document.querySelectorAll('article, [class*="ll-paper"], [data-slot="paper"]')].slice(0, 6).map((p) => {
      const s = getComputedStyle(p);
      const before = getComputedStyle(p, '::before');
      return {
        tag: p.tagName,
        cls: (p.className || '').toString().slice(0, 70),
        tooth: (p.className || '').toString().match(/ll-tooth-[a-z]+/)?.[0] ?? null,
        bgImage: s.backgroundImage.slice(0, 90),
        beforeBg: before.backgroundImage.slice(0, 90),
        beforeSize: before.backgroundSize,
      };
    });
    const face = document.querySelector('.ll-face');
    return {
      faceBg: face ? getComputedStyle(face).backgroundImage.slice(0, 120) : null,
      faceSize: face ? getComputedStyle(face).backgroundSize : null,
      papers,
    };
  })()`);
  console.log("NOTE", JSON.stringify(note, null, 2));
  await browser.screenshot("docs/phase13a/shots/5-note-texture.png");
} finally {
  await browser.close();
}
