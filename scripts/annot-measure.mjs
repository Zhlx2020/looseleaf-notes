// 实测批注的行矩形:对比 host.getClientRects()(上游 useMarkInk 的依据)
// 与 Range.selectNodeContents(TextNode) 得到的真实文字矩形,再对比笔迹 <g> 的包围盒。
// 用法: node scripts/annot-measure.mjs <url> [waitMs] [--width=1440] [--json]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2];
const waitMs = Number(process.argv[3] ?? 8000);
const widthArg = process.argv.find((a) => a.startsWith("--width="));
const WIDTH = widthArg ? Number(widthArg.slice("--width=".length)) : 1280;
const JSON_OUT = process.argv.includes("--json");
const PORT = 9380 + Math.floor(Math.random() * 15);

const userDataDir = mkdtempSync(join(tmpdir(), "ll-measure-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    `--window-size=${WIDTH},1000`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EVAL = String.raw`(() => {
  const merge = (rects) => {
    const out = [];
    for (const r of rects) {
      if (!(r.w >= 0.5 && r.h >= 0.5)) continue;
      const same = out.find((o) => Math.min(o.y + o.h, r.y + r.h) - Math.max(o.y, r.y) > 0.6 * Math.min(o.h, r.h));
      if (same) {
        const l = Math.min(same.x, r.x), t = Math.min(same.y, r.y);
        const rr = Math.max(same.x + same.w, r.x + r.w), b = Math.max(same.y + same.h, r.y + r.h);
        same.x = l; same.y = t; same.w = rr - l; same.h = b - t;
      } else out.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    }
    return out;
  };
  const rectsOf = (list) => [...list].map((r) => ({ x: +r.left.toFixed(1), y: +r.top.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }));

  const SEL = '[data-slot="highlight"],[data-slot="circled"],[data-slot="underline"],[data-slot="strike"],[data-slot="scribble"]';
  const hosts = [...document.querySelectorAll(SEL)];
  const rows = hosts.map((host, i) => {
    // <mark> 自带 padding-inline: 0.12em(配负 margin),getClientRects 会把它算进去。
    // 这不是溢出,比较时扣掉宿主自身的左右 padding。
    const cs = getComputedStyle(host);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const hostLines = merge(rectsOf(host.getClientRects())).map((l) => ({ ...l, w: l.w - padX }));

    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const textRects = [];
    let n;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      textRects.push(...rectsOf(range.getClientRects()));
    }
    const textLines = merge(textRects);

    const svgs = [...host.querySelectorAll(":scope > svg[data-ink]")].map((s) => {
      const r = s.getBoundingClientRect();
      // <g> 的包围盒才是真正画出来的笔迹范围(SVG 自身还带着 pad)
      const g = s.querySelector("g");
      const gr = g ? g.getBoundingClientRect() : null;
      return {
        x: +r.left.toFixed(1),
        y: +r.top.toFixed(1),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        ink: gr
          ? { x: +gr.left.toFixed(1), y: +gr.top.toFixed(1), w: +gr.width.toFixed(1), h: +gr.height.toFixed(1) }
          : null,
      };
    });

    const inline = [...host.querySelectorAll("strong,em,a,code,del,s,u,mark")].map((e) => e.tagName.toLowerCase());
    const maxDelta = Math.max(0, ...hostLines.map((hl) => {
      const tl = textLines.find((t) => Math.min(t.y + t.h, hl.y + hl.h) - Math.max(t.y, hl.y) > 0.5 * Math.min(t.h, hl.h));
      return tl ? hl.w - tl.w : hl.w;
    }));

    return {
      i,
      slot: host.dataset.slot,
      text: (host.textContent || "").slice(0, 26),
      para: (host.closest("p,h1,h2,h3,li,blockquote,td")?.textContent || "").slice(0, 18),
      inline: [...new Set(inline)],
      hostLines,
      textLines,
      svgs,
      maxWidthDelta: +maxDelta.toFixed(1),
      overflow: maxDelta > 2,
    };
  });
  return {
    ready: document.querySelectorAll("[data-ink-ready]").length,
    svgTotal: document.querySelectorAll('svg[data-ink]:not([data-ink="sheet"])').length,
    rows,
  };
})()`;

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
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url });
  await sleep(waitMs);

  const res = await send("Runtime.evaluate", { expression: EVAL, returnByValue: true, awaitPromise: false });
  const data = res?.result?.value;
  if (!data) {
    console.error("evaluate failed", JSON.stringify(res).slice(0, 800));
    process.exit(1);
  }

  if (JSON_OUT) {
    console.log(JSON.stringify(data, null, 2));
    ws.close();
    chrome.kill();
    return;
  }

  console.log(`data-ink-ready 宿主: ${data.ready}, ink SVG: ${data.svgTotal}`);
  console.log(`批注数: ${data.rows.length}`);
  let bad = 0;
  for (const r of data.rows) {
    const line = `#${String(r.i).padStart(2)} ${r.slot.padEnd(9)} "${r.text}"`;
    const widths = (lines) => lines.map((l) => `${l.x.toFixed(0)}+${l.w.toFixed(0)}`).join(" / ");
    const t = r.textLines[0];
    const ink = r.svgs[0]?.ink;
    const v = t && ink ? `  上 ${(t.y - ink.y).toFixed(1)} 下 ${(ink.y + ink.h - (t.y + t.h)).toFixed(1)}` : "";
    console.log(
      `${line}\n     段落「${r.para}」 host 行 ${r.hostLines.length} [${widths(r.hostLines)}]  text 行 ${r.textLines.length} [${widths(r.textLines)}]  Δw ${r.maxWidthDelta}px  svg ${r.svgs.length}${v}  行内元素 ${r.inline.join(",") || "-"}  ${r.overflow ? "OVERFLOW" : "ok"}`,
    );
    if (r.overflow) bad++;
  }
  console.log(bad === 0 ? "\n结论: 没有发现行矩形溢出(Δw ≤ 2px)" : `\n结论: ${bad} 个批注出现行矩形溢出`);

  ws.close();
  chrome.kill();
  process.exit(bad === 0 ? 0 : 2);
}

main().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
