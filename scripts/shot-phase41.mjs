// Phase 41 交付截图 + 断言:编辑器插入对话骨架 / 详情页对话渲染 / 时间线摘要无泄露 / 375 窄屏。
// 用法:BASE=http://localhost:3046 node scripts/shot-phase41.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3046";
const OUT = "docs/phase41/shots";
const USER = process.env.P41_USER ?? "p41demo";
const PASS = process.env.P41_PASS ?? "p41-demo-pass";
const ids = JSON.parse(readFileSync("scripts/seed-phase41-ids.json", "utf8"));
const [NOTE_A, , NOTE_C] = ids.map((n) => n.id);

mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

async function signInCookie() {
  const res = await fetch(`${BASE}/api/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USER, password: PASS }),
  });
  if (!res.ok) throw new Error(`signin failed: ${res.status} ${await res.text()}`);
  const raw = res.headers.getSetCookie?.()?.[0] ?? res.headers.get("set-cookie");
  const value = /ll_session=([^;]+)/.exec(raw ?? "")?.[1];
  if (!value) throw new Error("no ll_session cookie");
  return value;
}

const cookie = await signInCookie();
const c = await launch({ width: 1440, height: 1200, port: 9413 });
const errors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const report = {};

/** 交付截图不要 Next 开发态角标(本页的 Date.now 预渲染告警是既有现象)。 */
async function hideDevOverlay() {
  await c.eval(`(() => {
    let s = document.getElementById("p41-hide-dev");
    if (!s) {
      s = document.createElement("style");
      s.id = "p41-hide-dev";
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(s);
    }
  })()`);
}

async function screenshot(path) {
  await hideDevOverlay();
  await c.screenshot(path);
}

try {
  await c.send("Network.enable");
  await c.send("Network.setCookie", { name: "ll_session", value: cookie, url: BASE, path: "/", httpOnly: true });

  /* ---------- 1) 时间线:摘要不泄露 ```chat ---------- */
  await c.goto(`${BASE}/?q=p41demo`, { waitMs: 3200 });
  await c.waitFor(`document.querySelectorAll("article h2").length >= 3`, { timeout: 15000 }).catch(() => {});
  report.timeline = await c.eval(`(() => {
    const cards = [...document.querySelectorAll("article")].filter((a) => a.querySelector("h2"));
    return cards.map((a) => ({
      title: a.querySelector("h2")?.textContent?.trim() ?? "",
      summary: a.querySelector("p")?.textContent?.trim() ?? "",
    }));
  })()`);
  const allText = report.timeline.map((x) => x.title + " " + x.summary).join(" ");
  check("时间线出现 3 条演示笔记", report.timeline.length === 3, JSON.stringify(report.timeline));
  check("时间线无围栏语法泄露", !allText.includes("```") && !/chat/.test(allText), allText);
  check("时间线摘要无「我:」前缀", !/我[:：]/.test(allText), allText);
  check(
    "纯对话笔记标题取自首条消息",
    report.timeline.some((x) => x.title.includes("只有一段对话的纸")),
    JSON.stringify(report.timeline.map((x) => x.title)),
  );
  await c.eval("window.scrollTo(0,0)");
  await sleep(500);
  await screenshot(`${OUT}/1-timeline.png`);

  /* ---------- 2) 详情页:官方 Message 行 ---------- */
  await c.goto(`${BASE}/note/${NOTE_A}`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  await sleep(500);
  report.detail = await c.eval(`(() => {
    const block = document.querySelector('[data-slot="chat-block"]');
    const rows = [...block.querySelectorAll('[data-slot="message"]')];
    const bubbles = [...block.querySelectorAll('[data-slot="bubble"]')];
    const firstText = block.querySelector('[data-slot="message-text"]');
    const cs = getComputedStyle(bubbles[0]);
    return {
      rows: rows.length,
      aligns: rows.map((r) => r.getAttribute("data-align")),
      speakers: rows.map((r) => r.querySelector('[data-slot="message-header"]')?.textContent?.trim() ?? null),
      avatars: rows.map((r) => (r.querySelector('[data-slot="message-avatar"]') ? 1 : 0)),
      texts: [...block.querySelectorAll('[data-slot="message-text"]')].map((n) => n.textContent.trim()),
      jitterSpans: block.querySelectorAll('[data-slot="message-text"] span[style*="--jy"]').length,
      voiceSpans: firstText ? firstText.querySelectorAll("span").length : -1,
      fontFamily: cs.fontFamily,
      codeBlocksInBlock: block.querySelectorAll("pre, [data-slot=code-block]").length,
      blockBox: (() => { const r = block.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
    };
  })()`);
  check("对话渲染为 4 行 Message", report.detail.rows === 4, JSON.stringify(report.detail.aligns));
  check("「我」靠右、对方靠左", JSON.stringify(report.detail.aligns) === JSON.stringify(["end", "start", "end", "start"]), JSON.stringify(report.detail.aligns));
  check("说话人名字取自行首", JSON.stringify(report.detail.speakers) === JSON.stringify(["我", "Ta", "我", "Ta"]), JSON.stringify(report.detail.speakers));
  check("首行有头像、连续同人后续行无头像", JSON.stringify(report.detail.avatars) === JSON.stringify([1, 0, 0, 1]) || JSON.stringify(report.detail.avatars) === JSON.stringify([1, 1, 1, 1]), JSON.stringify(report.detail.avatars));
  check("消息文字无逐词抖动(正文层不手绘)", report.detail.jitterSpans === 0, `jitter spans=${report.detail.jitterSpans}`);
  check("对话不再渲染成代码块", report.detail.codeBlocksInBlock === 0);
  check("气泡文字用系统中文字体栈", !/Kevin Sans/i.test(report.detail.fontFamily), report.detail.fontFamily.slice(0, 60));
  await c.eval(`window.scrollTo(0,0)`);
  await sleep(600);
  await screenshot(`${OUT}/2-detail.png`);

  // 对话块局部大图
  const clip = await c.eval(`(() => {
    const el = document.querySelector('[data-slot="chat-block"]');
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 24), y: Math.max(0, r.y + window.scrollY - 16), width: Math.min(r.width + 48, 1000), height: r.height + 32 };
  })()`);
  await hideDevOverlay();
  const shot = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { ...clip, scale: 2 },
  });
  writeFileSync(`${OUT}/2b-chat-closeup.png`, Buffer.from(shot.data, "base64"));

  /* ---------- 3) 降级:缺冒号 / 空消息 ---------- */
  await c.goto(`${BASE}/note/${NOTE_C}`, { waitMs: 2600 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  report.degraded = await c.eval(`(() => {
    const block = document.querySelector('[data-slot="chat-block"]');
    const rows = [...block.querySelectorAll('[data-slot="message"]')];
    return {
      rows: rows.length,
      texts: [...block.querySelectorAll('[data-slot="message-text"]')].map((n) => n.textContent.trim()),
      plainBubbles: [...block.querySelectorAll('[data-slot="bubble"]')].filter((b) => getComputedStyle(b).borderStyle.includes("dashed")).length,
    };
  })()`);
  check("缺冒号行降级为普通气泡、空消息被跳过", report.degraded.rows === 3, JSON.stringify(report.degraded.texts));
  check("降级行是虚线纸片气泡", report.degraded.plainBubbles === 1, `dashed=${report.degraded.plainBubbles}`);

  /* ---------- 4) 编辑器插入骨架 ---------- */
  await c.goto(`${BASE}/note/new`, { waitMs: 2600 });
  await c.waitFor(`!!document.querySelector('button[title="对话"]')`, { timeout: 15000 });
  await c.click('button[title="对话"]');
  await sleep(600);
  report.editor = await c.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta?.value ?? "", focused: document.activeElement === ta, caret: ta?.selectionStart ?? -1 };
  })()`);
  check("工具栏「对话」插入 chat 围栏骨架", report.editor.value.includes("```chat") && report.editor.value.includes("我: ") && report.editor.value.includes("Ta: "), JSON.stringify(report.editor.value));
  check("光标落在第一行内容处", report.editor.focused && report.editor.caret === report.editor.value.indexOf("我: ") + 3, `caret=${report.editor.caret}`);
  await screenshot(`${OUT}/3-editor-skeleton.png`);

  // 直接往骨架里写两行,验证实时预览
  await c.send("Input.insertText", { text: "今天试了新的控制台。\nTa: 效果如何?" });
  await sleep(1400);
  report.editorPreview = await c.eval(`(() => {
    const pv = document.querySelector('[data-preview] [data-slot="chat-block"]');
    if (!pv) return null;
    return {
      rows: pv.querySelectorAll('[data-slot="message"]').length,
      texts: [...pv.querySelectorAll('[data-slot="message-text"]')].map((n) => n.textContent.trim()),
    };
  })()`);
  check("编辑器预览实时渲染对话", report.editorPreview && report.editorPreview.rows === 2, JSON.stringify(report.editorPreview));
  await screenshot(`${OUT}/4-editor-preview.png`);

  /* ---------- 5) 375 窄屏 ---------- */
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 2, mobile: true });
  await c.goto(`${BASE}/note/${NOTE_A}`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  await sleep(500);
  report.narrow = await c.eval(`(() => {
    const block = document.querySelector('[data-slot="chat-block"]');
    const bubbles = [...block.querySelectorAll('[data-slot="bubble"]')];
    return {
      overflowX: document.documentElement.scrollWidth > innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth,
      widths: bubbles.map((b) => Math.round(b.getBoundingClientRect().width)),
      blockWidth: Math.round(block.getBoundingClientRect().width),
    };
  })()`);
  check("375 宽无横向溢出", report.narrow.overflowX === false, JSON.stringify(report.narrow));
  check("气泡不超过对话块 80%", report.narrow.widths.every((w) => w <= report.narrow.blockWidth * 0.81), JSON.stringify(report.narrow.widths));
  await c.eval(`(() => {
    const el = document.querySelector('[data-slot="chat-block"]');
    const r = el.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, r.top + window.scrollY - 120));
  })()`);
  await sleep(500);
  await screenshot(`${OUT}/5-narrow-375.png`);
} finally {
  await c.close();
}

report.checks = results;
report.errors = errors.slice(0, 6);
report.hydration = hydration;
console.log(JSON.stringify(report, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
