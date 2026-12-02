// 验证 P3:运行期不再从 GitHub Pages 拉字体,且 Kevin Sans 从本地加载成功。
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2] ?? "http://localhost:3000/";
const PORT = 9336;
const userDataDir = mkdtempSync(join(tmpdir(), "ll-fontrt-"));
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-sandbox",
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDataDir}`,
  "--window-size=1280,1000", "about:blank",
], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (targets.length) break; } catch {}
    await sleep(250);
  }
  const page = targets.find((t) => t.type === "page") ?? targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const requests = [];
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); return; }
    if (m.method === "Network.requestWillBeSent") requests.push(m.params.request.url);
  };
  await new Promise((r) => (ws.onopen = r));
  await send("Network.enable");
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url });
  await sleep(6000);

  const expr = `(async () => {
    const links = [...document.querySelectorAll('link[data-ll-fonts]')].map(l => l.href);
    const faces = [];
    document.fonts.forEach(f => faces.push({ family: f.family, status: f.status }));
    let loaded = {};
    try {
      await document.fonts.load('16px "Kevin Sans Hand"');
      await document.fonts.load('16px "Kevin Sans Script"');
      loaded.hand = document.fonts.check('16px "Kevin Sans Hand"');
      loaded.script = document.fonts.check('16px "Kevin Sans Script"');
    } catch (e) { loaded.error = String(e); }
    return { links, faces, loaded };
  })()`;
  const res = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  const origin = new URL(url).origin;
  const external = requests.filter((u) => /^https?:/i.test(u) && !u.startsWith(origin));
  console.log("外部请求:", external.length ? external : "无");
  console.log("data-ll-fonts 链接:", res.result?.value?.links ?? res);
  console.log("Kevin Sans 可用:", JSON.stringify(res.result?.value?.loaded ?? {}));
  ws.close();
  chrome.kill();
}

main().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
