// 极简 CDP 客户端 —— 用 Node 内置 WebSocket 驱动无头 Chrome,不依赖 puppeteer/playwright。
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ width = 1440, height = 1000, port = 9333, hideScrollbars = true } = {}) {
  const userDataDir = join(tmpdir(), `cdp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      ...(hideScrollbars ? ["--hide-scrollbars"] : []),
      "--no-first-run",
      "--disable-extensions",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      `--window-size=${width},${height}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let targets = null;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        targets = page;
        break;
      }
    } catch {
      /* not up yet */
    }
  }
  if (!targets) {
    proc.kill();
    throw new Error("Chrome CDP 未就绪");
  }

  const ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("CDP 连接失败"));
  });

  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      if (p) {
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? "")})`));
        else p.resolve(msg.result);
      }
    } else if (msg.method) {
      const arr = listeners.get(msg.method);
      if (arr) for (const fn of arr) fn(msg.params);
    }
  };

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const on = (method, fn) => {
    const arr = listeners.get(method) ?? [];
    arr.push(fn);
    listeners.set(method, arr);
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });

  const api = {
    send,
    on,
    async goto(url, { waitMs = 1500 } = {}) {
      await send("Page.navigate", { url });
      await sleep(waitMs);
    },
    async eval(expression, { awaitPromise = true } = {}) {
      const r = await send("Runtime.evaluate", {
        expression,
        awaitPromise,
        returnByValue: true,
        userGesture: true,
      });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      }
      return r.result?.value;
    },
    async waitFor(expression, { timeout = 15000, interval = 200 } = {}) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        const v = await api.eval(expression).catch(() => false);
        if (v) return v;
        await sleep(interval);
      }
      throw new Error(`waitFor 超时: ${expression}`);
    },
    async rect(selector) {
      return api.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height, left: r.x, top: r.y }; })()`);
    },
    async click(selector) {
      const r = await api.rect(selector);
      if (!r) throw new Error(`找不到元素: ${selector}`);
      await api.clickAt(r.x, r.y);
      return r;
    },
    async clickAt(x, y) {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
      await sleep(120);
    },
    async drag(points, { stepDelay = 12 } = {}) {
      const [first, ...rest] = points;
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: first[0], y: first[1], button: "none" });
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: first[0], y: first[1], button: "left", buttons: 1, clickCount: 1 });
      for (const [x, y] of rest) {
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
        await sleep(stepDelay);
      }
      const last = rest[rest.length - 1] ?? first;
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: last[0], y: last[1], button: "left", buttons: 0, clickCount: 1 });
      await sleep(120);
    },
    async screenshot(path) {
      const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const { writeFileSync, mkdirSync } = await import("node:fs");
      const { dirname } = await import("node:path");
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(r.data, "base64"));
      return path;
    },
    async close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      proc.kill();
    },
  };

  return api;
}

export { sleep };
