// 任务 8:生产性能基线(一次可信数字即可)。测首页 + 富渲染详情页的 TTFB / LCP。
// 用法: node scripts/verify-perf.mjs  (prod server 在 3009)
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3009";

const c = await launch({ width: 1440, height: 1000 });

async function measure(url) {
  await c.send("Network.enable");
  await c.send("Performance.enable");

  const timing = { requestStart: 0, responseStart: 0, domContent: 0, load: 0 };
  c.on("Network.requestWillBeSent", (p) => {
    if (p.request.url.startsWith(BASE) && p.request.url.split("?")[0].split("#")[0].endsWith("/") && timing.requestStart === 0) {
      timing.requestStart = p.timestamp * 1000;
    }
  });
  c.on("Network.responseReceived", (p) => {
    if (p.response.url === url && timing.responseStart === 0) {
      timing.responseStart = p.timestamp * 1000;
    }
  });

  await c.send("Page.navigate", { url });
  await c.waitFor(`document.readyState === 'complete'`, { timeout: 30000 });
  await sleep(500);

  // LCP:PerformanceObserver 只能测导航后的,这里用 Performance 的 navigation timing + 最大图片/文本
  const metrics = await c.eval(`
    (async () => {
      const nav = performance.getEntriesByType('navigation')[0];
      const ttfb = nav ? nav.responseStart : null;
      // 粗略 LCP:取加载完成后视口内最大可见块元素(文本块/图片)的渲染完成时间近似
      const lcpCandidates = [...document.querySelectorAll('h1,h2,article,img,p')].map((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        if (r.bottom < 0 || r.top > innerHeight) return null;
        return { size: r.width * r.height, tag: el.tagName };
      }).filter(Boolean).sort((a,b) => b.size - a.size);
      return { ttfb, lcpCandidate: lcpCandidates[0] ?? null, domContent: nav?.domContentLoadedEventStart, load: nav?.loadEventStart, resourceCount: performance.getEntriesByType('resource').length };
    })()
  `);
  return { ...timing, ...metrics };
}

const home = await measure(`${BASE}/`);
console.log("首页:", JSON.stringify(home, null, 2));

// 富渲染详情页:打开一条含表格的笔记(分屏测试那条)
const richUrl = await (async () => {
  const res = await fetch(`${BASE}/api/memos?view=all`);
  const j = await res.json();
  const note = (j.notes ?? []).find((n) => n.content.includes("| 列A"));
  return note ? `${BASE}/note/${note.id}` : null;
})();

if (richUrl) {
  const rich = await measure(richUrl);
  console.log("富渲染详情页:", JSON.stringify(rich, null, 2));
} else {
  console.log("富渲染详情页: 未找到含表格的笔记");
}

// 运行期外网依赖:检查页面上是否有指向外部域的 link/script(字体 CDN 等)
const external = await c.eval(`
  (() => {
    const hosts = new Set();
    for (const el of document.querySelectorAll('link[href], script[src], img[src]')) {
      const src = el.getAttribute('href') || el.getAttribute('src');
      if (!src) continue;
      if (/^https?:\\/\\//.test(src) && !src.startsWith(location.origin)) {
        hosts.add(new URL(src).hostname);
      }
    }
    return [...hosts];
  })()
`);
console.log("运行期外域请求:", JSON.stringify(external));

await c.close();
