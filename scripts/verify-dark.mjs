// 深色桌面验收:prefers-color-scheme: dark 下,桌面深色、纸仍浅色、文字清晰。
import { launch } from "./cdp.mjs";

const browser = await launch({ width: 1440, height: 1800 });
try {
  // 模拟深色偏好
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });

  await browser.goto("http://localhost:3003/", { waitMs: 3500 });
  const timeline = await browser.eval(`(() => {
    const main = document.querySelector('main');
    const paper = document.querySelector('[data-slot="paper"]');
    const deskStyle = getComputedStyle(main);
    const deskBg = deskStyle.getPropertyValue('--ll-desk').trim();
    return {
      deskBg,
      deskActual: deskStyle.backgroundColor,
      paperBg: paper ? getComputedStyle(paper).getPropertyValue('--ll-paper').trim() : null,
      inkColor: getComputedStyle(document.body).getPropertyValue('--ll-ink').trim(),
    };
  })()`);
  console.log("TIMELINE_DARK", JSON.stringify(timeline));
  await browser.screenshot("docs/spike-polish/timeline-dark.png");

  await browser.goto("http://localhost:3003/note/kKgjMmxb8ZfZBq4Hf8Ak5F", { waitMs: 3500 });
  const note = await browser.eval(`(() => {
    const desk = document.querySelector('.ll-note-desk');
    const paper = document.querySelector('article[data-slot="paper"]');
    return {
      deskBg: desk ? getComputedStyle(desk).backgroundColor : null,
      paperBg: paper ? getComputedStyle(paper).getPropertyValue('--ll-paper').trim() : null,
    };
  })()`);
  console.log("NOTE_DARK", JSON.stringify(note));
  await browser.screenshot("docs/spike-polish/note-dark.png");
} finally {
  await browser.close();
}
