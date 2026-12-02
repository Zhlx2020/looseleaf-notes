import { launch } from "./cdp.mjs";

const c = await launch({ width: 1600, height: 1100 });
try {
  await c.goto("http://localhost:3005/?page=2", { waitMs: 3000 });
  const info = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="分页"]');
      if (!nav) return { found: false };
      const r = nav.getBoundingClientRect();
      return {
        found: true,
        text: nav.textContent.trim(),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        viewportH: innerHeight,
        links: [...nav.querySelectorAll('a,span')].map((e) => ({
          t: e.textContent.trim(),
          href: e.getAttribute('href'),
          disabled: e.getAttribute('aria-disabled'),
        })),
      };
    })()
  `);
  console.log(JSON.stringify(info, null, 2));
} finally {
  await c.close();
}
