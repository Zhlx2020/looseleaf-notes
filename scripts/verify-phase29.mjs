// Phase 29 验收:
// 1) 详情页不再有「画一笔」
// 2) 管理动作门禁:非 ADMIN 非作者隐藏(详情页 ⋯ 整组隐藏;首页卡片图钉+⋯隐藏)
//    ADMIN 与作者本人可见;作者在自己的笔记上保留「编辑」
// 用法:BASE=http://localhost:3034 node scripts/verify-phase29.mjs
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3034";
const OUT = "docs/phase29/shots";
mkdirSync(OUT, { recursive: true });

/* ---------- env ---------- */
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const MEMOS = (env.MEMOS_BASE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
if (!PAT) throw new Error("MEMOS_PAT 未配置");

const stamp = String(Date.now()).slice(-6);
const DEMO_USER = `p29demo${stamp}`;
const DEMO_PASS = "p29-demo-pass";
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });

async function memos(method, path, body) {
  const res = await fetch(MEMOS + path, {
    method,
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return json;
}

async function app(method, path, body, cookie) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = `ll_session=${cookie}`;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, res };
}

async function signinDemo() {
  const res = await fetch(`${BASE}/api/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: DEMO_USER, password: DEMO_PASS }),
  });
  if (!res.ok) throw new Error(`signin demo failed: ${res.status} ${await res.text()}`);
  const raw = res.headers.getSetCookie?.()?.[0] ?? res.headers.get("set-cookie");
  const value = /ll_session=([^;]+)/.exec(raw ?? "")?.[1];
  if (!value) throw new Error("no ll_session cookie");
  return value;
}

const adminUser = (await memos("GET", "/api/auth/me")).user;
await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "门禁演示" });

const demoCookie = await signinDemo();
const created = await app("POST", "/api/memos", {
  content: `${DEMO_USER} 自己的笔记\n\n这张笔记用来验证作者本人仍可管理。`,
}, demoCookie);
if (created.status !== 201) throw new Error(`create demo note failed: ${created.status} ${JSON.stringify(created.json)}`);
const demoNoteId = created.json.note.id;

// 找一条 qoder 的现有笔记(非 demo 新建的)
const list = await app("GET", "/api/memos?pageSize=50");
const qoderNote = (list.json?.notes ?? []).find(
  (n) => n.creator === `users/${adminUser.username}` && n.id !== demoNoteId,
);
if (!qoderNote) throw new Error("找不到 qoder 的笔记用作「他人笔记」样本");

// admin cookie:会话是 base64url(JSON),与 BFF 同格式(PAT 可直接当 Bearer 调 Memos)
const adminCookie = Buffer.from(
  JSON.stringify({
    token: PAT,
    user: {
      name: adminUser.name,
      username: adminUser.username,
      displayName: adminUser.displayName || adminUser.username,
      avatarUrl: adminUser.avatarUrl ?? "",
      role: adminUser.role,
    },
    expiresAt: Date.now() + 10 * 60_000,
  }),
  "utf8",
).toString("base64url");

/* ---------- 浏览器 ---------- */
const c = await launch({ width: 1440, height: 1200, port: 9441 });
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

/** 移除 Next dev 的浮层(既有 Date.now 冷预渲染警告会挂 Issue 角标 / dev tools)。 */
async function hideDevOverlay() {
  await c
    .eval(`(() => {
      if (!document.getElementById("__p29_hide_dev")) {
        const s = document.createElement("style");
        s.id = "__p29_hide_dev";
        s.textContent = "nextjs-portal{display:none !important}";
        document.head.appendChild(s);
      }
    })()`)
    .catch(() => {});
}

async function setCookie(value) {
  await c.send("Network.setCookie", {
    name: "ll_session",
    value,
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
}

const triggerExpr = `!!document.querySelector('button[aria-label="更多操作"]')`;

const shots = {};
try {
  await c.send("Network.enable");

  /* --- 普通用户看别人的笔记 --- */
  await setCookie(demoCookie);
  await c.goto(`${BASE}/note/${qoderNote.id}`, { waitMs: 3500 });
  await sleep(1200);
  shots.demoOther = await c.eval(`({
    hasCanvasEntry: /画一笔/.test(document.body.textContent),
    hasShare: /分享图/.test(document.body.textContent),
    hasMenuTrigger: !!document.querySelector('button[aria-label="更多操作"]'),
    hasPin: !!document.querySelector('button[aria-label="置顶"], button[aria-label="取消置顶"]'),
    title: document.querySelector("h1")?.textContent?.trim(),
  })`);
  // 这页正文很长,滚到纸底的操作区 —— 「画一笔」原本就在这里,现在只剩「分享图」。
  await c.eval(`(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("分享图"));
    btn?.scrollIntoView({ block: "center" });
    return !!btn;
  })()`);
  await sleep(600);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/1-detail-other-user-no-actions.png`);

  /* --- 普通用户看自己的笔记:作者本人可管理 --- */
  await c.goto(`${BASE}/note/${demoNoteId}`, { waitMs: 3500 });
  await c.waitFor(triggerExpr, { timeout: 8000 });
  await c.click('button[aria-label="更多操作"]');
  await sleep(500);
  shots.demoOwn = await c.eval(`({
    hasMenuTrigger: !!document.querySelector('button[aria-label="更多操作"]'),
    menuItems: [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim()),
    hasCanvasEntry: /画一笔/.test(document.body.textContent),
  })`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/2-detail-author-menu.png`);

  /* --- 普通用户首页:别人的卡没有图钉/⋯,自己的卡有 --- */
  await c.goto(`${BASE}/`, { waitMs: 3800 });
  await sleep(1500);
  shots.demoHome = await c.eval(`({
    noteCards: [...document.querySelectorAll('a[href^="/note/"]')].filter((a) => /^\\/note\\/[A-Za-z0-9]{8,}$/.test(a.getAttribute("href") ?? "")).length,
    menuTriggers: document.querySelectorAll('button[aria-label="更多操作"]').length,
    pins: document.querySelectorAll('button[aria-label="置顶"], button[aria-label="取消置顶"]').length,
  })`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/3-home-nonadmin.png`);

  /* --- ADMIN 看同一条笔记 --- */
  await setCookie(adminCookie);
  await c.goto(`${BASE}/note/${qoderNote.id}`, { waitMs: 3500 });
  await c.waitFor(triggerExpr, { timeout: 8000 });
  shots.adminDetail = await c.eval(`({
    hasMenuTrigger: !!document.querySelector('button[aria-label="更多操作"]'),
    hasCanvasEntry: /画一笔/.test(document.body.textContent),
    hasShare: /分享图/.test(document.body.textContent),
  })`);
  await c.click('button[aria-label="更多操作"]');
  await sleep(500);
  shots.adminMenu = await c.eval(`({
    menuItems: [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim()),
  })`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/4-detail-admin-menu.png`);

  /* --- ADMIN 首页:每张卡都有图钉 + ⋯ --- */
  await c.goto(`${BASE}/`, { waitMs: 3800 });
  await sleep(1500);
  shots.adminHome = await c.eval(`({
    noteCards: [...document.querySelectorAll('a[href^="/note/"]')].filter((a) => /^\\/note\\/[A-Za-z0-9]{8,}$/.test(a.getAttribute("href") ?? "")).length,
    menuTriggers: document.querySelectorAll('button[aria-label="更多操作"]').length,
    pins: document.querySelectorAll('button[aria-label="置顶"], button[aria-label="取消置顶"]').length,
  })`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/5-home-admin.png`);
} finally {
  await c.close();
}

/* ---------- 判定 ---------- */
check("详情页无「画一笔」(普通用户看他人)", !shots.demoOther?.hasCanvasEntry);
check("详情页保留「分享图」", shots.demoOther?.hasShare);
check("非作者普通用户:详情 ⋯ 隐藏", !shots.demoOther?.hasMenuTrigger);
check("非作者普通用户:详情无图钉", !shots.demoOther?.hasPin);
check("作者本人:详情 ⋯ 可见", shots.demoOwn?.hasMenuTrigger);
check(
  "作者本人菜单含 编辑/移至分册/归档/删除",
  ["编辑", "移至分册", "归档", "删除"].every((k) => (shots.demoOwn?.menuItems ?? []).some((t) => t.includes(k))),
  JSON.stringify(shots.demoOwn?.menuItems),
);
check("作者本人详情也无「画一笔」", !shots.demoOwn?.hasCanvasEntry);
check("普通用户首页:只有自己的卡有管理动作", shots.demoHome?.menuTriggers === 1 && shots.demoHome?.pins === 1, JSON.stringify(shots.demoHome));
check("ADMIN:详情 ⋯ 可见", shots.adminDetail?.hasMenuTrigger);
check("ADMIN:详情菜单完整", (shots.adminMenu?.menuItems ?? []).length >= 4, JSON.stringify(shots.adminMenu?.menuItems));
check("ADMIN:详情无「画一笔」", !shots.adminDetail?.hasCanvasEntry);
check(
  "ADMIN:首页每张卡都有图钉 + ⋯",
  shots.adminHome?.menuTriggers === shots.adminHome?.noteCards && shots.adminHome?.pins === shots.adminHome?.noteCards,
  JSON.stringify(shots.adminHome),
);
// 已知既有问题(Phase 9c/10a 起记录,非本阶段范围):dev 冷预渲染的
// `Date.now()` unstable value 警告。它不是页面运行时错误,生产构建不出现。
const realErrors = errors.filter((e) => !/unstable value `?Date\.now\(\)`?/.test(e));
check("无 console error(忽略既有 dev 冷预渲染警告)", realErrors.length === 0, realErrors.slice(0, 4).join(" | "));
check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 4).join(" | "));

/* ---------- 清理 ---------- */
await app("DELETE", `/api/memos/${demoNoteId}`, null, demoCookie).catch(() => {});
await memos("DELETE", `/api/users/${DEMO_USER}`).catch((e) => errors.push(String(e)));

const report = { demoUser: DEMO_USER, qoderNoteId: qoderNote.id, demoNoteId, shots, errors: errors.slice(0, 8), hydration };
writeFileSync(`${OUT}/report.json`, JSON.stringify({ report, results }, null, 2));
console.log(JSON.stringify({ report, results }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
