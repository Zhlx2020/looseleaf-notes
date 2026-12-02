// Phase 30 验收:编辑器预览滚动同步 + 滚动条隐藏。
//
// 用法:BASE=http://localhost:3035 node scripts/verify-phase30.mjs
//
// 自带最小 CDP 客户端(不使用 scripts/cdp.mjs):那里固定了
// --hide-scrollbars,会把滚动条本身藏掉,无法证明「CSS 隐藏了滚动条」。
// 这里启动真实 Chrome(headless new,滚动条可见),用几何量测 + 截图验收。
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3035";
const OUT = "docs/phase30/shots";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- env / session ---------- */
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const MEMOS = (env.MEMOS_BASE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
if (!PAT) throw new Error("MEMOS_PAT 未配置");

const meRes = await fetch(`${MEMOS}/api/auth/me`, { headers: { Authorization: `Bearer ${PAT}` } });
if (!meRes.ok) throw new Error(`读取 Memos 当前用户失败:${meRes.status}`);
const me = (await meRes.json()).user;
const cookie = Buffer.from(
  JSON.stringify({
    token: PAT,
    user: {
      name: me.name,
      username: me.username,
      displayName: me.displayName || me.username,
      avatarUrl: me.avatarUrl ?? "",
      role: me.role,
    },
    expiresAt: Date.now() + 10 * 60_000,
  }),
  "utf8",
).toString("base64url");

/* ---------- 最小 CDP 客户端 ---------- */
const PORT = 9450;
const userDataDir = mkdtempSync(join(tmpdir(), "ll-p30-"));
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--no-first-run",
    "--disable-extensions",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userDataDir}`,
    "--window-size=1440,1000",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let targets = null;
for (let i = 0; i < 60; i++) {
  await sleep(250);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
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
  chrome.kill();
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
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
  } else if (msg.method) {
    for (const fn of listeners.get(msg.method) ?? []) fn(msg.params);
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
const evalJs = async (expression) => {
  const r = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
};
const screenshot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  writeFileSync(join(OUT, name), Buffer.from(r.data, "base64"));
};
/** 真实鼠标点击(Radix Tabs 靠 mousedown 激活,程序化 click() 不可靠)。 */
const clickExpr = async (expr) => {
  const r = await evalJs(`(() => {
    const el = ${expr};
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!r) throw new Error(`找不到点击目标:${expr}`);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x, y: r.y, button: "none" });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(200);
};

mkdirSync(OUT, { recursive: true });
await send("Page.enable");
await send("Runtime.enable");
await send("Network.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 2, mobile: false });
await send("Network.setCookie", { name: "ll_session", value: cookie, url: BASE, path: "/", httpOnly: true, sameSite: "Lax" });

const errors = [];
const hydration = [];
on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const MARK = "P30 滚动同步验收";
const detailText = (i) =>
  `第 ${i + 1} 节。这一段用来把编辑器的左栏撑过两屏:滚动左栏时,右栏应当按比例跟随;` +
  `把光标放到文末打字时,右栏应当自动跟到最后一行。纸面保持朴素,滚动条不画出来,` +
  `但滚轮、触控板与拖动仍然可以滚动。手绘感只留在外壳与批注层,正文仍是系统中文字体。`;
const LONG_TEXT = [
  `# ${MARK}`,
  "",
  "这是一篇用于验收滚动同步的长文,内容只是占位,不需要保存。",
  "",
  ...Array.from({ length: 18 }, (_, i) => `## ${i + 1}. 占位小节\n\n${detailText(i)}\n`),
  "## 结尾\n\n最后一行:光标到这里时,右栏也应该到底。",
].join("\n");

let createdNoteId = null;
try {
  await send("Page.navigate", { url: `${BASE}/note/new` });
  await sleep(3500);

  // 等编辑器就绪
  for (let i = 0; i < 40; i++) {
    if (await evalJs(`!!document.querySelector('.ll-editor-area')`).catch(() => false)) break;
    await sleep(250);
  }
  await evalJs(`(() => {
    if (!document.getElementById("__p30_hide_dev")) {
      const s = document.createElement("style");
      s.id = "__p30_hide_dev";
      s.textContent = "nextjs-portal{display:none !important}";
      document.head.appendChild(s);
    }
  })()`);

  // 用长文填充 textarea(原生 setter + input 事件,让 React onChange 走真实路径)
  await evalJs(`window.__p30text = ${JSON.stringify(LONG_TEXT)}`);
  const filledLen = await evalJs(`(() => {
    const ta = document.querySelector('.ll-editor-area');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, window.__p30text);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    // 基线:光标与两栏都回到顶部
    ta.focus();
    ta.setSelectionRange(0, 0);
    ta.scrollTop = 0;
    const pv = document.querySelector('.ll-editor-preview');
    pv.scrollTop = 0;
    return ta.value.length;
  })()`);
  await sleep(1400); // 300ms 预览防抖 + 渲染

  check("长文已填入编辑器(>2 屏)", filledLen > 2000, `chars=${filledLen}`);

  const base = await evalJs(`(() => {
    const ta = document.querySelector('.ll-editor-area');
    const pv = document.querySelector('.ll-editor-preview');
    return {
      taScrollH: ta.scrollHeight,
      taClientH: ta.clientHeight,
      pvScrollH: pv.scrollHeight,
      pvClientH: pv.clientHeight,
      taTop: ta.scrollTop,
      pvTop: pv.scrollTop,
    };
  })()`);
  check(
    "左栏内容超过两屏(可滚)",
    base.taScrollH - base.taClientH > base.taClientH * 2,
    JSON.stringify(base),
  );
  check("右栏内容超过两屏(可滚)", base.pvScrollH - base.pvClientH > base.pvClientH * 2, JSON.stringify(base));

  await screenshot("1-before-scroll.png");

  /* --- A. 滚动左栏 → 右栏按比例跟随 --- */
  await evalJs(`(() => {
    const ta = document.querySelector('.ll-editor-area');
    ta.scrollTop = Math.round((ta.scrollHeight - ta.clientHeight) * 0.55);
  })()`);
  await sleep(400);
  const afterScroll = await evalJs(`(() => {
    const ratio = (el) => { const max = el.scrollHeight - el.clientHeight; return max > 0 ? el.scrollTop / max : 0; };
    const ta = document.querySelector('.ll-editor-area');
    const pv = document.querySelector('.ll-editor-preview');
    return { taRatio: ratio(ta), pvRatio: ratio(pv), taTop: ta.scrollTop, pvTop: pv.scrollTop };
  })()`);
  check(
    "滚动左栏 55% → 右栏按比例跟随",
    Math.abs(afterScroll.pvRatio - afterScroll.taRatio) < 0.02 && Math.abs(afterScroll.taRatio - 0.55) < 0.02,
    JSON.stringify(afterScroll),
  );
  await screenshot("2-scroll-synced.png");

  /* --- 回环检查:只动右栏,左栏不受影响 --- */
  const loop = await evalJs(`(() => {
    const ta = document.querySelector('.ll-editor-area');
    const pv = document.querySelector('.ll-editor-preview');
    const before = ta.scrollTop;
    pv.scrollTop = 0;
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve({ before, after: ta.scrollTop }))));
  })()`);
  check("右栏滚动不回写左栏(无回环)", loop.before === loop.after, JSON.stringify(loop));

  /* --- B. 光标到文末 + 打字 → 右栏跟到底 --- */
  const caretBottom = await evalJs(`(() => {
    const ta = document.querySelector('.ll-editor-area');
    ta.focus();
    ta.scrollTop = ta.scrollHeight;
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('select', { bubbles: true }));
    return { top: ta.scrollTop, max: ta.scrollHeight - ta.clientHeight };
  })()`);
  await sleep(400);
  const afterCaret = await evalJs(`(() => {
    const ratio = (el) => { const max = el.scrollHeight - el.clientHeight; return max > 0 ? el.scrollTop / max : 0; };
    return { pvRatio: ratio(document.querySelector('.ll-editor-preview')) };
  })()`);
  check("光标移到文末 → 右栏跟到底部", afterCaret.pvRatio > 0.97, JSON.stringify({ caretBottom, afterCaret }));

  await send("Input.insertText", { text: "\n\n打字跟随:这一段是在文末真实键入的。" });
  await sleep(1200); // 防抖 + 预览重渲染
  const afterTyping = await evalJs(`(() => {
    const ratio = (el) => { const max = el.scrollHeight - el.clientHeight; return max > 0 ? el.scrollTop / max : 0; };
    const ta = document.querySelector('.ll-editor-area');
    const pv = document.querySelector('.ll-editor-preview');
    return {
      taRatio: ratio(ta),
      pvRatio: ratio(pv),
      pvMax: pv.scrollHeight - pv.clientHeight,
      pvTop: pv.scrollTop,
      tailVisible: pv.scrollTop + pv.clientHeight >= pv.scrollHeight - 2,
      valueTail: ta.value.slice(-30),
    };
  })()`);
  check("文末打字后右栏仍贴底(跟到最后一行)", afterTyping.pvRatio > 0.97 && afterTyping.tailVisible, JSON.stringify(afterTyping));
  check("键入内容已进入编辑器", afterTyping.valueTail.includes("打字跟随"), afterTyping.valueTail);
  await screenshot("3-typing-end-synced.png");

  /* --- C. 滚动条视觉隐藏,滚动能力保留 --- */
  const scrollbars = await evalJs(`(() => {
    const pick = (el) => {
      const cs = getComputedStyle(el);
      const borderV = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      const borderH = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
      return {
        scrollbarWidth: cs.scrollbarWidth,
        overflowY: cs.overflowY,
        overflowX: cs.overflowX,
        // offset 含边框;减去边框才是滚动条占位
        vBarWidth: el.offsetWidth - el.clientWidth - borderV,
        hBarHeight: el.offsetHeight - el.clientHeight - borderH,
        borderV,
        borderH,
        scrollable: el.scrollHeight > el.clientHeight,
      };
    };
    return {
      textarea: pick(document.querySelector('.ll-editor-area')),
      preview: pick(document.querySelector('.ll-editor-preview')),
      toolbar: pick(document.querySelector('.ll-editor-toolbar')),
      page: {
        docScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
        winScrollY: window.scrollY,
      },
    };
  })()`);
  check("左栏 textarea 隐藏滚动条", scrollbars.textarea.scrollbarWidth === "none" && scrollbars.textarea.vBarWidth === 0, JSON.stringify(scrollbars.textarea));
  check("右栏预览隐藏滚动条", scrollbars.preview.scrollbarWidth === "none" && scrollbars.preview.vBarWidth === 0, JSON.stringify(scrollbars.preview));
  check("工具栏隐藏滚动条", scrollbars.toolbar.scrollbarWidth === "none" && scrollbars.toolbar.hBarHeight === 0, JSON.stringify(scrollbars.toolbar));
  check(
    "滚动能力保留(overflow auto + 内容可滚)",
    scrollbars.textarea.overflowY === "auto" && scrollbars.preview.overflowY === "auto" && scrollbars.textarea.scrollable && scrollbars.preview.scrollable,
    JSON.stringify({ ta: scrollbars.textarea, pv: scrollbars.preview }),
  );
  check("页面自身不滚动(视口高布局)", scrollbars.page.docScroll === 0 && scrollbars.page.winScrollY === 0, JSON.stringify(scrollbars.page));
  await screenshot("4-no-scrollbars.png");

  /* --- D. 阅读 tab:单栏也隐藏滚动条 --- */
  await clickExpr(`[...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent.trim() === "阅读")`);
  await sleep(900);
  const readPane = await evalJs(`(() => {
    const el = [...document.querySelectorAll('[data-preview]')].find((n) => !n.classList.contains('ll-editor-preview'));
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      scrollbarWidth: cs.scrollbarWidth,
      vBarWidth: el.offsetWidth - el.clientWidth,
      scrollable: el.scrollHeight > el.clientHeight,
    };
  })()`);
  check("阅读 tab 隐藏滚动条且仍可滚", readPane && readPane.scrollbarWidth === "none" && readPane.vBarWidth === 0 && readPane.scrollable, JSON.stringify(readPane));
  await screenshot("5-read-tab.png");

  /* --- E. 控制台 --- */
  const realErrors = errors.filter((e) => !/unstable value `?Date\.now\(\)`?/.test(e));
  check("无 console error(忽略既有 dev 冷预渲染警告)", realErrors.length === 0, realErrors.slice(0, 4).join(" | "));
  check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 4).join(" | "));
} finally {
  try {
    ws.close();
  } catch {
    /* ignore */
  }
  chrome.kill();
}

/* ---------- 清理自动保存产生的验收笔记 ---------- */
try {
  const listRes = await fetch(`${BASE}/api/memos?pageSize=30`, {
    headers: { Cookie: `ll_session=${cookie}` },
  });
  const list = await listRes.json();
  for (const note of list.notes ?? []) {
    if ((note.content ?? "").includes(MARK)) {
      createdNoteId = note.id;
      await fetch(`${BASE}/api/memos/${note.id}`, {
        method: "DELETE",
        headers: { Cookie: `ll_session=${cookie}` },
      });
    }
  }
} catch (e) {
  errors.push(`cleanup: ${String(e)}`);
}

const report = { baseUrl: BASE, createdNoteId, results, errors: errors.slice(0, 8), hydration };
writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
