// Phase 43 交付截图 + 量测:宝丽来宽度收敛(w-full → w-full max-w-[26rem])。
// 用法:SHOT_TAG=before|after BASE=http://localhost:3048 node scripts/shot-phase43.mjs
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3048";
const TAG = process.env.SHOT_TAG === "after" ? "after" : "before";
const OUT = "docs/phase43/shots";
const ID = process.env.NOTE_ID ?? readFileSync("scripts/seed-phase43-id.txt", "utf8").trim();

const c = await launch({ width: 1440, height: 1200, port: 9415 });
const errors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

try {
  await c.goto(`${BASE}/note/${ID}`, { waitMs: 2400 });
  await c.waitFor(`document.querySelectorAll('[data-slot="polaroid"]').length >= 2`, { timeout: 25000 });
  await c.waitFor(
    `[...document.querySelectorAll('[data-slot="polaroid-image"] img')].every(i => i.complete && i.naturalWidth > 0)`,
    { timeout: 20000 },
  );
  await sleep(900);

  const report = await c.eval(`(() => {
    const polaroids = [...document.querySelectorAll('[data-slot="polaroid"]')];
    const figures = polaroids.map((p) => {
      const r = p.getBoundingClientRect();
      const photo = p.querySelector('[data-slot="polaroid-image"]');
      const pr = photo.getBoundingClientRect();
      const img = photo.querySelector('img');
      const ir = img.getBoundingClientRect();
      const cs = getComputedStyle(p);
      return {
        polaroidBox: [Math.round(r.width), Math.round(r.height)],
        left: Math.round(r.left), centerX: Math.round(r.left + r.width / 2),
        marginTop: cs.marginTop, marginBottom: cs.marginBottom,
        photoBox: [Math.round(pr.width), Math.round(pr.height)],
        imgBox: [Math.round(ir.width), Math.round(ir.height)],
        imgFit: getComputedStyle(img).objectFit,
        natural: [img.naturalWidth, img.naturalHeight],
        src: img.getAttribute('src'),
      };
    });
    // 两张宝丽来之间的垂直净距(上一张 bottom → 下一张 top)
    const rs = polaroids.map((p) => p.getBoundingClientRect());
    const gap = rs.length > 1 ? Math.round(rs[1].top - rs[0].bottom) : null;
    const col = document.querySelector('.ll-note-prose') ?? document.querySelector('article');
    const colRect = col?.getBoundingClientRect();
    return { figures, gap, proseWidth: colRect ? Math.round(colRect.width) : null, dpr: devicePixelRatio };
  })()`);

  await c.eval(`window.scrollTo(0,0)`);
  await sleep(500);
  await c.screenshot(`${OUT}/${TAG}-0-page.png`);

  for (const [i, name] of ["1-wide.png", "2-tall.png"].entries()) {
    await c.eval(`(() => {
      const el = document.querySelectorAll('[data-slot="polaroid"]')[${i}];
      const r = el.getBoundingClientRect();
      const y = r.top + window.scrollY - (innerHeight - r.height) / 2;
      window.scrollTo(0, Math.max(0, y));
    })()`);
    await sleep(700);
    await c.screenshot(`${OUT}/${TAG}-${name}`);
  }

  console.log(JSON.stringify({ id: ID, tag: TAG, report, errors: errors.slice(0, 6), hydration }, null, 2));
} finally {
  await c.close();
}
process.exit(0);