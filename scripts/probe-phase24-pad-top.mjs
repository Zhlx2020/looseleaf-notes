// 高倍率截取 pad 卡顶部,检查横线是否穿过标题。
import { writeFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3029";
const c = await launch({ width: 1440, height: 1400, port: 9426 });
try {
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-card-variant="pad"]')`, { timeout: 25000 });
  await new Promise((r) => setTimeout(r, 1200));
  const rect = await c.eval(`(() => {
    const el = document.querySelector('[data-card-variant="pad"]');
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: 480, height: 90 };
  })()`);
  const r = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
    clip: { ...rect, scale: 4 },
  });
  writeFileSync("docs/phase24/shots/5-pad-top-zoom.png", Buffer.from(r.data, "base64"));
  console.log(JSON.stringify(rect));
} finally {
  await c.close();
}
process.exit(0);
