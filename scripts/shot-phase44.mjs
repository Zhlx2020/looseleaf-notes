// Phase 44 交付截图 + 断言:官方 Bubble 气泡(手绘描边/填充/尾巴)、我/对方对比、375 窄屏。
// 用法:BASE=http://localhost:3049 node scripts/shot-phase44.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3049";
const OUT = "docs/phase44/shots";
const USER = process.env.P44_USER ?? "p41demo";
const PASS = process.env.P44_PASS ?? "p41-demo-pass";
const ids = JSON.parse(readFileSync("scripts/seed-phase44-ids.json", "utf8"));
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
const c = await launch({ width: 1440, height: 1200, port: 9444 });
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

async function hideDevOverlay() {
  await c.eval(`(() => {
    let s = document.getElementById("p44-hide-dev");
    if (!s) {
      s = document.createElement("style");
      s.id = "p44-hide-dev";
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
  await c.goto(`${BASE}/?q=p44demo`, { waitMs: 3200 });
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
  await c.eval("window.scrollTo(0,0)");
  await sleep(500);
  await screenshot(`${OUT}/1-timeline.png`);

  /* ---------- 2) 详情页:官方 Bubble 气泡 ---------- */
  await c.goto(`${BASE}/note/${NOTE_A}`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  await sleep(700);
  report.detail = await c.eval(`(() => {
    const block = document.querySelector('[data-slot="chat-block"]');
    const rows = [...block.querySelectorAll('[data-slot="message"]')];
    const bubbles = [...block.querySelectorAll('[data-slot="bubble"]')];
    return {
      rows: rows.length,
      group: block.getAttribute("data-slot"),
      aligns: rows.map((r) => r.getAttribute("data-align")),
      speakers: rows.map((r) => r.querySelector('[data-slot="message-header"]')?.textContent?.trim() ?? null),
      bubbles: bubbles.map((b) => {
        const content = b.querySelector('[data-slot="bubble-content"]');
        const svg = content?.querySelector("svg[data-ink]");
        const cs = getComputedStyle(content);
        return {
          variant: b.getAttribute("data-variant"),
          shape: b.getAttribute("data-shape"),
          align: b.getAttribute("data-align"),
          inkHost: !!content?.hasAttribute("data-ink-host") && !!svg,
          tail: !!b.querySelector('[data-part="tail"]'),
          cssBg: cs.backgroundColor,
          cssBorder: cs.borderStyle,
          cssBorderWidth: cs.borderTopWidth,
          classes: b.className,
          text: content?.textContent?.trim() ?? "",
          textColor: getComputedStyle(content.querySelector('[data-slot="message-text"]') ?? content).color,
        };
      }),
      jitterSpans: block.querySelectorAll('[data-slot="message-text"] span[style*="--jy"]').length,
      fontFamily: getComputedStyle(bubbles[0]).fontFamily,
      codeBlocksInBlock: block.querySelectorAll("pre, [data-slot=code-block]").length,
    };
  })()`);
  check("对话渲染为 4 行 Message(MessageGroup 官方骨架)", report.detail.rows === 4 && report.detail.group === "chat-block", JSON.stringify(report.detail.aligns));
  check("「我」靠右、对方靠左", JSON.stringify(report.detail.aligns) === JSON.stringify(["end", "start", "end", "start"]), JSON.stringify(report.detail.aligns));
  check(
    "气泡是官方 variant 组合(我=default 蓝,对方=muted 灰)",
    JSON.stringify(report.detail.bubbles.map((b) => b.variant)) === JSON.stringify(["default", "muted", "default", "muted"]),
    JSON.stringify(report.detail.bubbles.map((b) => b.variant)),
  );
  check("气泡 shape=cloud(官方云朵形)", report.detail.bubbles.every((b) => b.shape === "cloud"));
  check("每颗气泡都有 ink 绘制(data-ink-host + svg)", report.detail.bubbles.every((b) => b.inkHost));
  check("每颗气泡都有手绘尾巴(发送侧)", report.detail.bubbles.every((b) => b.tail));
  check("气泡不再有自定义 CSS 填充/描边(填充由 ink 画)", report.detail.bubbles.every((b) => b.cssBg === "rgba(0, 0, 0, 0)" && b.cssBorderWidth === "0px"), JSON.stringify(report.detail.bubbles.map((b) => [b.cssBg, b.cssBorder, b.cssBorderWidth])));
  check("气泡 class 无自定义 bg-/border- 残留", report.detail.bubbles.every((b) => !/bg-|border-|rounded-\[/.test(b.classes)), JSON.stringify(report.detail.bubbles.map((b) => b.classes)));
  check("消息文字无逐词抖动(正文层不手绘)", report.detail.jitterSpans === 0, `jitter spans=${report.detail.jitterSpans}`);
  check("对话不再渲染成代码块", report.detail.codeBlocksInBlock === 0);
  check("气泡文字用系统中文字体栈", !/Kevin Sans/i.test(report.detail.fontFamily), report.detail.fontFamily.slice(0, 60));
  check(
    "我/对方文字颜色不同(蓝底浅字 vs 灰底墨字)",
    report.detail.bubbles[0].textColor !== report.detail.bubbles[1].textColor,
    JSON.stringify([report.detail.bubbles[0].textColor, report.detail.bubbles[1].textColor]),
  );
  await c.eval(`window.scrollTo(0,0)`);
  await sleep(600);
  await screenshot(`${OUT}/2-detail.png`);

  // 对话块局部大图(滚动进视口后截 clip;captureBeyondViewport 会使墨迹层错位,不能用)
  await c.eval(`(() => {
    const el = document.querySelector('[data-slot="chat-block"]');
    const r = el.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, r.top + window.scrollY - 120));
  })()`);
  await sleep(600);
  await hideDevOverlay();
  const clip = await c.eval(`(() => {
    const el = document.querySelector('[data-slot="chat-block"]');
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.x - 16), y: Math.max(0, r.y - 16), width: Math.min(r.width + 32, 1420), height: Math.min(r.height + 32, 1160) };
  })()`);
  const shot = await c.send("Page.captureScreenshot", {
    format: "png",
    clip: { ...clip, scale: 2 },
  });
  writeFileSync(`${OUT}/2b-chat-closeup.png`, Buffer.from(shot.data, "base64"));

  /* ---------- 3) 降级:缺冒号 / 空消息 ---------- */
  await c.goto(`${BASE}/note/${NOTE_C}`, { waitMs: 2600 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  report.degraded = await c.eval(`(() => {
    const block = document.querySelector('[data-slot="chat-block"]');
    const bubbles = [...block.querySelectorAll('[data-slot="bubble"]')];
    return {
      rows: block.querySelectorAll('[data-slot="message"]').length,
      variants: bubbles.map((b) => b.getAttribute("data-variant")),
      tails: bubbles.map((b) => b.getAttribute("data-tail")),
      texts: [...block.querySelectorAll('[data-slot="message-text"]')].map((n) => n.textContent.trim()),
    };
  })()`);
  check("缺冒号行降级为官方 outline 气泡、空消息被跳过", report.degraded.rows === 3 && JSON.stringify(report.degraded.variants) === JSON.stringify(["default", "outline", "muted"]), JSON.stringify(report.degraded));
  check("降级行无尾巴(没有说话对象可指)", JSON.stringify(report.degraded.tails) === JSON.stringify([null, "false", null]), JSON.stringify(report.degraded.tails));

  /* ---------- 4) 编辑器:插入骨架 + 实时预览(官方气泡) ---------- */
  await c.goto(`${BASE}/note/new`, { waitMs: 2600 });
  await c.waitFor(`!!document.querySelector('button[title="对话"]')`, { timeout: 15000 });
  await c.click('button[title="对话"]');
  await sleep(600);
  report.editor = await c.eval(`(() => {
    const ta = document.querySelector('textarea[aria-label="笔记正文"]');
    return { value: ta?.value ?? "", focused: document.activeElement === ta, caret: ta?.selectionStart ?? -1 };
  })()`);
  check("工具栏「对话」插入 chat 围栏骨架(语法不变)", report.editor.value.includes("```chat") && report.editor.value.includes("我: ") && report.editor.value.includes("Ta: "), JSON.stringify(report.editor.value));
  check("光标落在第一行内容处", report.editor.focused && report.editor.caret === report.editor.value.indexOf("我: ") + 3, `caret=${report.editor.caret}`);

  await c.send("Input.insertText", { text: "今天试了新的控制台。\nTa: 效果如何?" });
  await sleep(1600);
  report.editorPreview = await c.eval(`(() => {
    const pv = document.querySelector('[data-preview] [data-slot="chat-block"]');
    if (!pv) return null;
    const bubbles = [...pv.querySelectorAll('[data-slot="bubble"]')];
    return {
      rows: pv.querySelectorAll('[data-slot="message"]').length,
      variants: bubbles.map((b) => b.getAttribute("data-variant")),
      inked: bubbles.every((b) => b.querySelector('[data-slot="bubble-content"] svg[data-ink]')),
    };
  })()`);
  check("编辑器预览实时渲染官方气泡", report.editorPreview && report.editorPreview.rows === 2 && report.editorPreview.inked, JSON.stringify(report.editorPreview));
  await screenshot(`${OUT}/3-editor-preview.png`);

  /* ---------- 5) 375 窄屏 ---------- */
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 900, deviceScaleFactor: 2, mobile: true });
  await c.goto(`${BASE}/note/${NOTE_A}`, { waitMs: 3000 });
  await c.waitFor(`!!document.querySelector('[data-slot="chat-block"]')`, { timeout: 15000 });
  await sleep(700);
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
  await screenshot(`${OUT}/4-narrow-375.png`);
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
