import { launch } from "./cdp.mjs";

const c = await launch({ width: 1600, height: 1100 });
try {
  await c.goto("http://localhost:3005/?q=笔记&page=2", { waitMs: 3000 });
  const info = await c.eval(`
    (() => {
      const nav = document.querySelector('nav[aria-label="分页"]');
      if (!nav) return { found: false };
      const r = nav.getBoundingClientRect();
      const scrollable = nav.closest('[data-slot="scroll-area"]');
      const vp = scrollable?.querySelector('[data-slot="scroll-area-viewport"]');
      return {
        found: true,
        text: nav.textContent.trim(),
        top: Math.round(r.top),
        viewportH: innerHeight,
        scrollHeight: vp?.scrollHeight,
        clientHeight: vp?.clientHeight,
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
