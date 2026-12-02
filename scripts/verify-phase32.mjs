// Phase 32 验收:多行圈注是否逐行各画一个椭圆。
//
// 判定(每个 `<span data-annot="circle">` 宿主):
// 1. ink SVG 数量 == 合并后的行矩形数量(单行 = 1);
// 2. 多行时每个椭圆水平外扩 ≤ 12px(防止退回「按宽度 6% 外扩」);
//    —— 单行保持上游原有椭圆(外扩约 14px),这是改动前用户已接受的形态,不判;
// 3. 每个椭圆竖直外扩 ≤ 12px(不会罩住相邻行的字);
// 4. 椭圆高度 < 1.6 × 行矩形高度(它只圈这一行,不是跨行大椭圆)。
//
// 用法: node scripts/verify-phase32.mjs <note-url> [--width=1440] [--wait=9000]
import { launch } from "./cdp.mjs";

const url = process.argv[2];
if (!url) {
  console.error("usage: node scripts/verify-phase32.mjs <note-url> [--width=1440] [--wait=9000]");
  process.exit(2);
}
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.slice(name.length + 3)) : fallback;
};
const width = arg("width", 1440);
const wait = arg("wait", 9000);

const api = await launch({ width, height: 1000, port: 9420 + Math.floor(Math.random() * 20) });
try {
  await api.goto(url, { waitMs: wait });
  const data = await api.eval(`(() => {
    const merge = (rects) => {
      const out = [];
      for (const r of rects) {
        if (!(r.w >= 0.5 && r.h >= 0.5)) continue;
        const same = out.find((o) => Math.min(o.y + o.h, r.y + r.h) - Math.max(o.y, r.y) > 0.6 * Math.min(o.h, r.h));
        if (same) {
          const l = Math.min(same.x, r.x), t = Math.min(same.y, r.y);
          const rr = Math.max(same.x + same.w, r.x + r.w), b = Math.max(same.y + same.h, r.y + r.h);
          same.x = l; same.y = t; same.w = rr - l; same.h = b - t;
        } else out.push({ ...r });
      }
      return out;
    };
    const hosts = [...document.querySelectorAll('[data-slot="circled"]')];
    return hosts.map((host, i) => {
      const rects = merge([...host.getClientRects()].map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height })));
      const svgs = [...host.querySelectorAll(':scope > svg[data-ink]')].map((s) => {
        const g = s.querySelector('g');
        const b = g.getBoundingClientRect();
        return { x: b.left, y: b.top, w: b.width, h: b.height };
      });
      return {
        i,
        text: (host.textContent || "").slice(0, 24),
        rects,
        svgs,
      };
    });
  })()`);

  let fail = 0;
  const bad = (msg) => {
    fail++;
    console.log("  FAIL " + msg);
  };
  console.log(`width=${width}  圈注宿主 ${data.length}`);

  for (const h of data) {
    console.log(`#${h.i} "${h.text}"  行 ${h.rects.length}  svg ${h.svgs.length}`);
    if (h.svgs.length !== h.rects.length) bad(`svg 数量 ${h.svgs.length} != 行数 ${h.rects.length}(应逐行各一个)`);
    h.rects.forEach((r, k) => {
      const s = h.svgs[k];
      if (!s) return;
      const left = r.x - s.x;
      const right = s.x + s.w - (r.x + r.w);
      const top = r.y - s.y;
      const bottom = s.y + s.h - (r.y + r.h);
      console.log(
        `    line ${k}: 外扩 L ${left.toFixed(1)} R ${right.toFixed(1)} T ${top.toFixed(1)} B ${bottom.toFixed(1)}  高度 ${s.h.toFixed(1)} / 行 ${r.h.toFixed(1)}`,
      );
      if (h.rects.length > 1 && (left > 12 || right > 12))
        bad(`line ${k} 水平外扩过大 (L ${left.toFixed(1)}, R ${right.toFixed(1)}),像整段大椭圆`);
      if (left < -1.5 || right < -1.5) bad(`line ${k} 椭圆没有包住文字 (L ${left.toFixed(1)}, R ${right.toFixed(1)})`);
      if (top > 12 || bottom > 12) bad(`line ${k} 竖直探出过多 (T ${top.toFixed(1)}, B ${bottom.toFixed(1)}),可能压到相邻行`);
      if (s.h > r.h * 1.6) bad(`line ${k} 椭圆高度 ${s.h.toFixed(1)} 超过行高 ${r.h.toFixed(1)} 的 1.6 倍,是跨行大椭圆`);
    });
  }

  console.log(fail === 0 ? "\nPASS: 多行圈注逐行成圈,单行仍是一个椭圆" : `\nFAIL: ${fail} 项不符合`);
  process.exitCode = fail === 0 ? 0 : 1;
} finally {
  await api.close();
}
