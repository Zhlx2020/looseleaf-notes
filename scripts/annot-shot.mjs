// 用 CDP 截图 —— 支持整页、裁剪特写、深色桌面模拟。
// 用法:
//   node scripts/annot-shot.mjs <url> <out.png> [--full] [--dark] [--clip=x,y,w,h] [--scale=2] [--width=1440] [--height=900]
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const args = process.argv.slice(2);
const url = args[0];
const out = args[1];
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

if (!url || !out) {
  console.error("usage: node scripts/annot-shot.mjs <url> <out.png> [--full] [--dark] [--clip=x,y,w,h] [--scale=2]");
  process.exit(1);
}

const width = Number(opt("width", 1440));
const height = Number(opt("height", 900));
const scale = Number(opt("scale", 2));
const dark = flag("dark");
const full = flag("full");
const clip = opt("clip", "");
const select = opt("select", "");
const pad = Number(opt("pad", 16));
const PORT = 9340 + Math.floor(Math.random() * 40);

const userDataDir = mkdtempSync(join(tmpdir(), "ll-annot-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    // 关掉 LCD 次像素抗锯齿,否则文字边缘会出现彩色描边,像素分析会被误判成彩色笔迹
    "--disable-lcd-text",
    "--force-color-profile=srgb",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(path) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return res.json();
}

async function main() {
  let targets;
  for (let i = 0; i < 60; i++) {
    try {
      targets = await getJson("/json/list");
      if (targets.length) break;
    } catch {}
    await sleep(250);
  }
  if (!targets?.length) throw new Error("Chrome CDP 没起来");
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

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  if (dark) {
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });
  } else {
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }],
    });
  }

  await send("Page.navigate", { url });
  // 等首屏 + 批注测量(ResizeObserver / fonts.ready 之后才有笔迹)
  await sleep(7000);

  // 可选:截图前在页面里跑一段 JS(诊断用,比如临时去掉某个样式)
  const evalFile = opt("eval-file", "");
  if (evalFile) {
    const expr = readFileSync(evalFile, "utf8");
    const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    console.log("eval:", JSON.stringify(r?.result?.value ?? r).slice(0, 300));
    await sleep(500);
  }

  // 关键:先量内容高度,再把视口拉到整页高度,让页面按最终宽度重新排版。
  // 直接用 captureBeyondViewport + 小于视口的 clip 会让 Chrome 重排,
  // 纸面会被压成一条竖条(踩过)。
  const metrics = await send("Page.getLayoutMetrics");
  const size = metrics.cssContentSize ?? metrics.contentSize;
  const finalHeight = full || select || clip ? Math.ceil(size.height) : height;
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: finalHeight,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await sleep(700);

  let shot;
  if (select) {
    const box = await send("Runtime.evaluate", {
      expression: `(() => { const el = document.querySelector(${JSON.stringify(select)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }; })()`,
      returnByValue: true,
    });
    const r = box?.result?.value;
    if (!r) throw new Error("找不到元素:" + select);
    shot = await send("Page.captureScreenshot", {
      format: "png",
      clip: {
        x: Math.max(0, r.x - pad),
        y: Math.max(0, r.y - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
        scale: 1,
      },
    });
  } else if (clip) {
    const [x, y, w, h] = clip.split(",").map(Number);
    shot = await send("Page.captureScreenshot", {
      format: "png",
      clip: { x, y, width: w, height: h, scale: 1 },
    });
  } else {
    // 视口已经被拉到整页高度,直接截视口即可 —— 不要用 captureBeyondViewport,
    // 它会把绝对定位的笔迹 SVG 拉伸/错位(踩过)。
    shot = await send("Page.captureScreenshot", { format: "png" });
  }

  if (!shot?.data) throw new Error("截图失败:" + JSON.stringify(shot));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, "base64"));
  console.log(`shot -> ${out}`);
  ws.close();
  chrome.kill();
}

main().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
