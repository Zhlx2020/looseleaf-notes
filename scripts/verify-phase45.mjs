// Phase 45 侧栏适配验证:去日历 + 内容高度 sticky 贴顶 + 232px 收窄。
// 检查 1920/1440/1280 三档:无横向滚动条、侧栏贴顶、纸面内容高度、列表宽度;
// 375 移动端抽屉可用性。单次 launch(唯一端口,避免连到旧 Chrome)。
import { launch } from "./cdp.mjs";

const BASE = "http://localhost:3050";
const OUT = "docs/phase45/shots";

const cdp = await launch({ width: 1440, height: 1000, port: 9445 });
const results = [];

try {
  for (const width of [1920, 1440, 1280]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1000,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await cdp.goto(`${BASE}/?_=p45`, { waitMs: 2500 });
    await cdp.waitFor(`document.querySelector('[data-slot="sidebar"]') !== null`);

    const info = await cdp.eval(`(() => {
      const sc = document.scrollingElement;
      const hScroll = sc.scrollWidth > sc.clientWidth;
      const sidebar = document.querySelector('[data-slot="sidebar"]');
      const r = sidebar ? sidebar.getBoundingClientRect() : null;
      // 侧栏内的日历是否已消失
      const calendar = sidebar ? sidebar.querySelector('[data-slot="calendar"], .rdp') : null;
      // 右侧列表列:找主内容列(max-w 由页面控制),用 timeline 卡片的父级
      const main = document.querySelector("main");
      const mainR = main ? main.getBoundingClientRect() : null;
      return {
        hScroll,
        sidebar: r ? { top: r.top, left: r.left, w: r.width, h: r.height, bottom: r.bottom } : null,
        calendarGone: !calendar,
        main: mainR ? { w: mainR.width, left: mainR.left, right: mainR.right } : null,
        viewport: { w: window.innerWidth, h: window.innerHeight },
      };
    })()`);
    results.push({ width, ...info });
    await cdp.screenshot(`${OUT}/home-${width}.png`);
  }

  // 375 移动端:抽屉触发按钮 → 打开抽屉
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.goto(`${BASE}/?_=p45`, { waitMs: 2500 });
  const mobile = await cdp.eval(`(() => {
    const trigger = document.querySelector('button[aria-label="打开分册"]');
    return { triggerPresent: !!trigger, hScroll: document.scrollingElement.scrollWidth > document.scrollingElement.clientWidth };
  })()`);
  if (mobile.triggerPresent) {
    await cdp.click('button[aria-label="打开分册"]');
    await new Promise((r) => setTimeout(r, 600));
  }
  const drawerOpen = await cdp.eval(
    `!!document.querySelector('[data-slot="sheet-content"], [data-sidebar="sidebar"][data-mobile="true"]')`,
  );
  await cdp.screenshot(`${OUT}/home-375-drawer.png`);
  results.push({ width: 375, ...mobile, drawerOpen });

  console.log(JSON.stringify(results, null, 2));
} finally {
  await cdp.close();
}
