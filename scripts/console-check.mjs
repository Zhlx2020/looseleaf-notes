// 用 Chrome DevTools Protocol 抓页面 console / 运行时异常,检查 hydration 警告。
// 用法: node scripts/console-check.mjs <url> [waitMs]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2] ?? "http://localhost:3000/";
const waitMs = Number(process.argv[3] ?? 9000);
const PORT = 9333;

const userDataDir = mkdtempSync(join(tmpdir(), "ll-chrome-"));
const chrome = spawn(CHROME, [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${userDataDir}`,
  "--window-size=1280,1200",
  "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(path) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return res.json();
}

async function main() {
  let targets;
  for (let i = 0; i < 40; i++) {
    try {
      targets = await getJson("/json/list");
      if (targets.length) break;
    } catch {}
    await sleep(250);
  }
  if (!targets?.length) throw new Error("Chrome CDP 没起来");
  const page = targets.find((t) => t.type === "page") ?? targets[0];

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const messages = [];
  const exceptions = [];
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
      return;
    }
    if (msg.method === "Runtime.consoleAPICalled") {
      const text = (msg.params.args ?? [])
        .map((a) => a.value ?? a.description ?? a.unserializableValue ?? "")
        .join(" ");
      messages.push({ type: msg.params.type, text });
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      exceptions.push(d.exception?.description ?? d.text ?? JSON.stringify(d));
    }
  };

  await new Promise((resolve) => (ws.onopen = resolve));
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Log.enable");
  await send("Page.navigate", { url });
  await sleep(waitMs);

  const hydration = messages.filter((m) => /hydrat|did not match|server rendered|mismatch/i.test(m.text));
  const errors = messages.filter((m) => m.type === "error");
  const warnings = messages.filter((m) => m.type === "warning");

  console.log(`console 消息 ${messages.length} 条, 异常 ${exceptions.length} 条`);
  console.log(`\n-- hydration 相关 (${hydration.length}) --`);
  for (const m of hydration) console.log(`  [${m.type}] ${m.text.slice(0, 400)}`);
  console.log(`\n-- error (${errors.length}) --`);
  for (const m of errors.slice(0, 20)) console.log(`  ${m.text.slice(0, 400)}`);
  console.log(`\n-- warning (${warnings.length}) --`);
  for (const m of warnings.slice(0, 20)) console.log(`  ${m.text.slice(0, 400)}`);
  console.log(`\n-- 未捕获异常 (${exceptions.length}) --`);
  for (const e of exceptions.slice(0, 10)) console.log(`  ${String(e).slice(0, 500)}`);

  ws.close();
  chrome.kill();
  const bad = hydration.length + exceptions.length + errors.length;
  process.exit(bad ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
