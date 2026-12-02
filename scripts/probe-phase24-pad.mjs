// 量测 pad 卡片的横线位置与摘要各行矩形,判断基线对齐 / 漂移。
import { launch } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3029";
const c = await launch({ width: 1440, height: 1200, port: 9425 });
try {
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-card-variant="pad"]')`, { timeout: 25000 });
  await new Promise((r) => setTimeout(r, 1200));
  const out = await c.eval(`(() => {
    const cards = [...document.querySelectorAll('[data-card-variant="pad"]')];
    return cards.map((card) => {
      const rect = card.getBoundingClientRect();
      const layer = card.querySelector('[data-slot="paper-rules"]');
      const ls = layer ? getComputedStyle(layer) : null;
      const lr = layer ? layer.getBoundingClientRect() : null;
      const p = card.querySelector("p");
      const h2 = card.querySelector("h2");
      const measure = (el) => {
        const out = [];
        if (!el) return out;
        const range = document.createRange();
        range.selectNodeContents(el);
        for (const r of range.getClientRects()) {
          if (r.height > 0) out.push({ top: Math.round(r.top - rect.top), bottom: Math.round(r.bottom - rect.top), h: Math.round(r.height) });
        }
        return out;
      };
      const lines = measure(p);
      const titleLines = measure(h2);
      // 规则线:span 内容盒顶部 = layer top + paddingTop(背景 content-box 起点),
      // 线在 backgroundPositionY + 30k
      const padTop = ls ? parseFloat(ls.paddingTop) : null;
      const bgY = ls ? parseFloat((ls.backgroundPosition || "0px").split(" ").pop()) : null;
      const rules = [];
      if (lr && padTop != null && bgY != null) {
        for (let k = 0; k < 8; k++) rules.push(Math.round((lr.top - rect.top) + padTop + bgY + k * 30));
      }
      return {
        cardTop: Math.round(rect.top + scrollY),
        cardH: Math.round(rect.height),
        layerTop: lr ? Math.round(lr.top - rect.top) : null,
        padTop,
        bgY,
        padding: ls?.padding,
        backgroundSize: ls?.backgroundSize,
        backgroundPosition: ls?.backgroundPosition,
        lines,
        titleLines,
        rules,
      };
    });
  })()`);
  console.log(JSON.stringify(out, null, 2));
} finally {
  await c.close();
}
process.exit(0);
