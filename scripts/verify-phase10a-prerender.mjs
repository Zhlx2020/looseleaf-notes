// A5 冷预渲染：删除 .next 后由外部启动 dev，再请求首页与真实笔记。
// 此脚本只负责页面与 console 验证；日志由调用方捕获。
import { launch, sleep } from "./cdp.mjs";
const BASE = process.env.P10A_BASE ?? "http://localhost:3009";
const c = await launch({ width: 1440, height: 1000 });
const messages = [];
c.on("Runtime.consoleAPICalled", p => {
  if (["error", "warning"].includes(p.type)) messages.push(p.args.map(a => a.value ?? a.description).join(" "));
});
c.on("Runtime.exceptionThrown", p => messages.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
try {
  await c.goto(`${BASE}/`, {waitMs: 2500});
  const id = await c.eval(`[...document.querySelectorAll('a[href^="/note/"]')].map(a => new URL(a.href).pathname.split('/').pop()).find(x => x && x !== 'new' && x !== 'sample')`);
  if (!id) throw new Error("首页没有可访问的笔记");
  await c.goto(`${BASE}/note/${id}`, {waitMs: 2500});
  await sleep(1000);
  console.log("A5_PAGE", id);
  console.log("A5_CONSOLE", JSON.stringify(messages));
  if (messages.some(m => m.includes("Date.now") || m.includes("unstable value") || m.includes("hydration"))) {
    throw new Error(messages.join("\n"));
  }
  console.log("PASS 首页与详情页无 Date.now / hydration 警告");
} finally { await c.close(); }
