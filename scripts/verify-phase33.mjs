// Phase 33 验收:新建分册不再双重提交。
// 场景 A:输入「p33测试」按 Enter —— 只应产生 1 个同名分册 / 1 次 POST /api/spaces。
// 场景 B:输入「p33点击」后点击别处触发 blur —— 同样只 1 个。
// 用法:BASE=http://localhost:3038 node scripts/verify-phase33.mjs
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3038";
const OUT = "docs/phase33/shots";
mkdirSync(OUT, { recursive: true });

/* ---------- env / API ---------- */
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const MEMOS = (env.MEMOS_BASE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
if (!PAT) throw new Error("MEMOS_PAT 未配置");

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });

async function memos(method, path) {
  const res = await fetch(MEMOS + path, {
    method,
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

async function app(method, path, cookie) {
  const res = await fetch(BASE + path, {
    method,
    headers: cookie ? { Cookie: `ll_session=${cookie}` } : {},
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

const adminUser = (await memos("GET", "/api/auth/me")).user;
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

const TITLE_ENTER = "p33测试";
const TITLE_BLUR = "p33点击";

async function listSpaces() {
  const r = await app("GET", "/api/spaces", adminCookie);
  if (r.status !== 200) throw new Error(`GET /api/spaces -> ${r.status}`);
  return r.json.spaces ?? [];
}

// Memos 的 space 对象没有 id 字段,只有 name = "spaces/<uuid>"。
const spaceId = (s) => String(s.name ?? "").split("/").pop();

async function deleteSpaceById(id) {
  return app("DELETE", `/api/spaces/${id}`, adminCookie);
}

// 幂等:清掉上一次运行遗留的同名测试分册(只按本测试专用的两个标题匹配)。
for (const s of await listSpaces()) {
  if (s.title === TITLE_ENTER || s.title === TITLE_BLUR) await deleteSpaceById(spaceId(s));
}

const baseline = await listSpaces();
const baselineIds = new Set(baseline.map((s) => spaceId(s)));
const cleanupIds = [];

/* ---------- 浏览器 ---------- */
const c = await launch({ width: 1440, height: 1000, port: 9443 });
const errors = [];
const hydration = [];
const spacePosts = [];
c.on("Runtime.consoleAPICalled", (p) => {
  const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
  if (p.type === "error") errors.push(text);
  if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
});
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);
c.on("Network.requestWillBeSent", (p) => {
  if (p.request.method === "POST" && /\/api\/spaces$/.test(p.request.url)) spacePosts.push(p.request.url);
});

async function hideDevOverlay() {
  await c
    .eval(`(() => {
      if (!document.getElementById("__p33_hide_dev")) {
        const s = document.createElement("style");
        s.id = "__p33_hide_dev";
        s.textContent = "nextjs-portal{display:none !important}";
        document.head.appendChild(s);
      }
    })()`)
    .catch(() => {});
}

const clickTextButton = (text) => `(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim().includes(${JSON.stringify(text)}));
  if (!b) return false;
  b.click();
  return true;
})()`;

const inputSelector = 'input[aria-label="新分册名"]';
const titleCount = async (title) => (await listSpaces()).filter((s) => s.title === title).length;

try {
  await c.send("Network.enable");
  await c.send("Network.setCookie", {
    name: "ll_session",
    value: adminCookie,
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });

  /* ===== 场景 A:Enter ===== */
  await c.goto(`${BASE}/`, { waitMs: 4500 });
  await c.waitFor(`!!document.querySelector('button')`, { timeout: 15000 });
  await sleep(1200);
  const openedA = await c.eval(clickTextButton("新分册"));
  if (!openedA) throw new Error("找不到「新分册」按钮");
  await c.waitFor(`!!document.querySelector(${JSON.stringify(inputSelector)})`, { timeout: 5000 });
  await c.click(inputSelector);
  await c.send("Input.insertText", { text: TITLE_ENTER });
  const typedA = await c.eval(`document.querySelector(${JSON.stringify(inputSelector)}).value`);
  check("Enter 路径:输入框收到真实输入", typedA === TITLE_ENTER, typedA);

  // 真实 Enter 键(原生表单 submit → createBook)
  await c.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
    text: "\r",
    unmodifiedText: "\r",
  });
  await c.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  });
  // 等到出现 1 个,再多等 2.5s 抓迟到的第二次提交(卸载 blur)
  await c.waitFor(`fetch("/api/spaces",{cache:"no-store"}).then(r=>r.json()).then(d=>(d.spaces??[]).filter(s=>s.title===${JSON.stringify(TITLE_ENTER)}).length>=1)`, { timeout: 10000 });
  await sleep(2500);
  const countA = await titleCount(TITLE_ENTER);
  const postsA = spacePosts.length;
  const spacesA = await listSpaces();
  const createdA = spacesA.filter((s) => s.title === TITLE_ENTER && !baselineIds.has(spaceId(s)));
  cleanupIds.push(...createdA.map(spaceId));
  await hideDevOverlay();
  await c.screenshot(`${OUT}/1-enter-single.png`);

  check("Enter 路径:同名分册恰好 1 个", countA === 1, `count=${countA}`);
  check("Enter 路径:POST /api/spaces 恰好 1 次", postsA === 1, `posts=${postsA}`);

  /* ===== 场景 B:blur(点别处) ===== */
  const postsBeforeB = spacePosts.length;
  const openedB = await c.eval(clickTextButton("新分册"));
  if (!openedB) throw new Error("第二次找不到「新分册」按钮");
  await c.waitFor(`!!document.querySelector(${JSON.stringify(inputSelector)})`, { timeout: 5000 });
  await c.click(inputSelector);
  await c.send("Input.insertText", { text: TITLE_BLUR });
  const typedB = await c.eval(`document.querySelector(${JSON.stringify(inputSelector)}).value`);
  check("blur 路径:输入框收到真实输入", typedB === TITLE_BLUR, typedB);

  // 点右侧桌面空白(非交互区)触发 blur
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1380, y: 650, button: "none" });
  await c.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 1380, y: 650, button: "left", buttons: 1, clickCount: 1 });
  await c.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 1380, y: 650, button: "left", buttons: 0, clickCount: 1 });
  await sleep(2500);
  const countB = await titleCount(TITLE_BLUR);
  const postsB = spacePosts.length - postsBeforeB;
  const spacesB = await listSpaces();
  cleanupIds.push(...spacesB.filter((s) => s.title === TITLE_BLUR && !baselineIds.has(spaceId(s))).map(spaceId));
  await hideDevOverlay();
  await c.screenshot(`${OUT}/2-blur-single.png`);

  check("blur 路径:同名分册恰好 1 个", countB === 1, `count=${countB}`);
  check("blur 路径:POST /api/spaces 恰好 1 次", postsB === 1, `posts=${postsB}`);

  const realErrors = errors.filter((e) => !/unstable value `?Date\.now\(\)`?/.test(e));
  check("无 console error(忽略既有 dev 冷预渲染警告)", realErrors.length === 0, realErrors.slice(0, 4).join(" | "));
  check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 4).join(" | "));

  writeFileSync(
    `${OUT}/report.json`,
    JSON.stringify(
      {
        report: { postsA, postsB, countA, countB, createdA: createdA.map((s) => ({ id: spaceId(s), title: s.title })), errors, hydration },
        results,
      },
      null,
      2,
    ),
  );
} finally {
  await c.close();
}

/* ---------- 清理:只删本轮创建的 p33 测试分册 ---------- */
for (const id of [...new Set(cleanupIds)]) {
  await app("DELETE", `/api/spaces/${id}`, adminCookie).catch(() => {});
}
const after = await listSpaces();
const leftover = after.filter((s) => s.title === TITLE_ENTER || s.title === TITLE_BLUR);
check("清理:测试分册已删除", leftover.length === 0, JSON.stringify(leftover.map((s) => s.title)));

console.log(JSON.stringify({ results }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
