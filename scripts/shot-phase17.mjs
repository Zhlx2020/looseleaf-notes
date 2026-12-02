// Phase 17 交付截图:登录页 / 顶栏用户区 / 评论区(登录+游客)/ 5 条分页。
// 用法: node scripts/shot-phase17.mjs
// 需要先有演示用户与一条带评论的笔记(scripts/verify-phase17.py 输出的 CLEANUP)。
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3022";
const OUT = "docs/phase17/shots";
const NOTE_ID = process.env.NOTE_ID ?? "CLB68guGbdMAPqC4pDk9oj";
const USER = process.env.P17_USER ?? "p17demo118013";
const PASS = process.env.P17_PASS ?? "p17-demo-pass";

mkdirSync(OUT, { recursive: true });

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

async function fullShot(c, path) {
  const { cssContentSize } = await c.send("Page.getLayoutMetrics");
  const { data } = await c.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: {
      x: 0,
      y: 0,
      width: Math.max(1, Math.ceil(cssContentSize.width)),
      height: Math.max(1, Math.ceil(cssContentSize.height)),
      scale: 1,
    },
  });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(data, "base64"));
  return path;
}

const cookie = await signInCookie();
console.log("signed in, launching chrome");
const c = await launch({ width: 1440, height: 1200, port: 9399 });
console.log("chrome ready");
const consoleErrors = [];
const hydration = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") consoleErrors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  consoleErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);

const report = {};
try {
  await c.send("Network.enable");

  // 1) 登录页(游客)
  await c.goto(`${BASE}/signin`, { waitMs: 2600 });
  await c.screenshot(`${OUT}/1-signin.png`);
  report.signin = await c.eval(`(() => {
    const form = document.querySelector("form");
    return {
      title: document.querySelector("h1")?.textContent?.trim(),
      inputs: [...document.querySelectorAll("form input")].map((i) => i.name || i.type),
      hasKbd: !!document.querySelector("[data-slot=kbd]"),
      paper: !!document.querySelector("[data-slot=paper]"),
    };
  })()`);

  // 2) 评论区(游客)
  await c.goto(`${BASE}/note/${NOTE_ID}`, { waitMs: 3200 });
  await c.eval(`document.querySelector('[aria-labelledby^="comments-title"]')?.scrollIntoView({block:"center"})`);
  await sleep(800);
  await c.screenshot(`${OUT}/4-comments-guest.png`);
  report.guest = await c.eval(`(() => {
    const section = document.querySelector('[aria-labelledby^="comments-title"]');
    return {
      comments: section?.querySelectorAll("article").length ?? 0,
      guestPrompt: !!section && /登录后评论/.test(section.textContent),
      form: !!section?.querySelector("textarea"),
    };
  })()`);

  // 3) 登录(设置 HttpOnly cookie 后重新导航)
  await c.send("Network.setCookie", {
    name: "ll_session",
    value: cookie,
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });

  // 4) 顶栏用户区
  await c.goto(`${BASE}/`, { waitMs: 3200 });
  await c.screenshot(`${OUT}/2-topbar-user.png`);
  report.topbar = await c.eval(`(() => {
    const paper = document.querySelector('header[data-slot=paper]');
    const txt = paper?.textContent ?? "";
    return {
      hasDisplayName: txt.includes("演示用户"),
      hasLogout: !!paper?.querySelector('[aria-label="退出登录"]'),
      hasLogin: /登录/.test(txt),
    };
  })()`);

  // 5) 分页:卡片数 + 滚到列表底部
  report.paging = await c.eval(`(() => {
    const ids = new Set([...document.querySelectorAll('a[href^="/note/"]')]
      .map((a) => a.getAttribute("href"))
      .filter((h) => /^\\/note\\/[A-Za-z0-9]{8,}$/.test(h)));
    const scrollers = [...document.querySelectorAll("*")]
      .filter((el) => el.scrollHeight > el.clientHeight + 80 && getComputedStyle(el).overflowY !== "visible")
      .map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 80), sh: el.scrollHeight, ch: el.clientHeight }));
    return { noteCards: ids.size, hasNext: /下一页/.test(document.body.textContent), scrollers };
  })()`);
  await c.eval(`(() => {
    const el = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 80 && getComputedStyle(e).overflowY !== "visible");
    if (el) el.scrollTop = el.scrollHeight;
    window.scrollTo(0, document.body.scrollHeight);
    return true;
  })()`);
  await sleep(900);
  await c.screenshot(`${OUT}/5-pagination-5.png`);
  await fullShot(c, `${OUT}/5b-pagination-full.png`);

  // 6) 评论区(登录)
  await c.goto(`${BASE}/note/${NOTE_ID}`, { waitMs: 3200 });
  await c.eval(`document.querySelector('[aria-labelledby^="comments-title"]')?.scrollIntoView({block:"center"})`);
  await sleep(800);
  await c.screenshot(`${OUT}/3-comments-signed.png`);
  report.signed = await c.eval(`(() => {
    const section = document.querySelector('[aria-labelledby^="comments-title"]');
    return {
      comments: section?.querySelectorAll("article").length ?? 0,
      form: !!section?.querySelector("textarea"),
      guestPrompt: !!section && /登录后评论/.test(section.textContent),
    };
  })()`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ report, consoleErrors, hydration }, null, 2));
