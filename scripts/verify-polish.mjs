// 打磨项验收:性能实测 + 窄屏 + reduced-motion + forced-colors。
import { launch } from "./cdp.mjs";

async function measure(browser, url, name) {
  await browser.goto(url, { waitMs: 3500 });
  const perf = await browser.eval(`(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const res = performance.getEntriesByType('resource');
    const js = res.filter(r => r.initiatorType === 'script').reduce((s, r) => s + (r.transferSize || 0), 0);
    const domCount = document.getElementsByTagName('*').length;
    const cards = document.querySelectorAll('[data-slot="paper"]').length;
    return {
      domTransfer: nav ? Math.round(nav.transferSize / 1024) : null,
      domCount,
      cards,
      jsBytes: Math.round(js / 1024),
    };
  })()`);
  console.log(name, JSON.stringify(perf));
}

const browser = await launch({ width: 1440, height: 2400 });
try {
  // 性能:时间线 DOM 节点数
  await measure(browser, "http://localhost:3003/", "TIMELINE_PERF");

  // 窄屏 375px
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 2, mobile: true });
  await browser.goto("http://localhost:3003/", { waitMs: 3000 });
  const narrow = await browser.eval(`(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      hasHOverflow: doc.scrollWidth > doc.clientWidth,
    };
  })()`);
  console.log("NARROW_375", JSON.stringify(narrow));
  await browser.screenshot("docs/spike-polish/timeline-375.png");

  // 详情页窄屏
  await browser.goto("http://localhost:3003/note/kKgjMmxb8ZfZBq4Hf8Ak5F", { waitMs: 3500 });
  const narrowNote = await browser.eval(`(() => {
    const doc = document.documentElement;
    const toc = document.querySelector('nav[aria-label="本篇目录"]');
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      hasHOverflow: doc.scrollWidth > doc.clientWidth,
      tocDisplay: toc ? getComputedStyle(toc).display : null,
    };
  })()`);
  console.log("NARROW_NOTE", JSON.stringify(narrowNote));
  await browser.screenshot("docs/spike-polish/note-375.png");

  // 恢复宽屏
  await browser.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 2400, deviceScaleFactor: 2, mobile: false });

  // reduced-motion
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await browser.goto("http://localhost:3003/", { waitMs: 3000 });
  await browser.screenshot("docs/spike-polish/timeline-reduced-motion.png");

  // forced-colors (Windows 高对比度)
  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }, { name: "forced-colors", value: "active" }] });
  await browser.goto("http://localhost:3003/", { waitMs: 3000 });
  await browser.screenshot("docs/spike-polish/timeline-forced-colors.png");

  console.log("all shots ok");
} finally {
  await browser.close();
}
