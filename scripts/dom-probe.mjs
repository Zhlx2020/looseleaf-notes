// 在真实浏览器里跑一段 JS 并打印结果(布局诊断用)。
// 用法: node scripts/dom-probe.mjs <url> "<expression>" [--width=1440] [--height=900] [--dark]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
import { readFileSync } from "node:fs";

const url = process.argv[2];
const exprFile = process.argv.find((a) => a.startsWith("--file="));
const expr = exprFile ? readFileSync(exprFile.slice("--file=".length), "utf8") : process.argv[3];
const opt = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const WIDTH = Number(opt("width", 1440));
const HEIGHT = Number(opt("height", 900));
const DARK = process.argv.includes("--dark");
const PORT = 9420 + Math.floor(Math.random() * 15);

const userDataDir = mkdtempSync(join(tmpdir(), "ll-dom-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();

async function main() {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await getJson("/json/list");
      if (targets.length) break;
    } catch {}
    await sleep(250);
  }
  const page = targets.find((t) => t.type === "page") ?? targets[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg.result);
      pending.delete(msg.id);
    }
  };
  await new Promise((resolve) => (ws.onopen = resolve));
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  if (DARK) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await send("Page.navigate", { url });
  await sleep(6000);
  const res = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (res?.result?.value !== undefined) console.log(JSON.stringify(res.result.value, null, 2));
  else console.log(JSON.stringify(res, null, 2).slice(0, 3000));
  ws.close();
  chrome.kill();
}

main().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
