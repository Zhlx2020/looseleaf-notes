// Phase 45 补充量测:1440 视口下三栏宽度(侧栏 / 列表 / 统计卡)。
import { launch } from "./cdp.mjs";

const cdp = await launch({ width: 1440, height: 1000, port: 9449 });
try {
  await cdp.goto("http://localhost:3050/", { waitMs: 2500 });
  const r = await cdp.eval(`(() => {
    const out = [];
    document.querySelectorAll("main *").forEach((n) => {
      const w = n.getBoundingClientRect().width;
      if (w > 500 && w < 900) out.push({ tag: n.tagName, w, top: Math.round(n.getBoundingClientRect().top) });
    });
    return out.slice(0, 6);
  })()`);
  console.log(JSON.stringify(r, null, 1));
} finally {
  await cdp.close();
}
