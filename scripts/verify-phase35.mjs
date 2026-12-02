// Phase 35 验收:详情页状态贴纸选择器
// 1) 有权限(ADMIN / 作者):贴纸可点击 → 官方 sticker-picker → 选态 → PATCH meta → 刷新后保持
// 2) 弹层可用性:13 项全部可见可点(无内滚动折叠)、宽印章不压叠相邻项
// 3) 「无贴纸」选项把 meta.sticker 删掉,其余 meta(如 pinned)保留
// 4) 无贴纸笔记:⋯ 菜单有「贴一张」,打开同一个 picker
// 5) 权限三格:非管理员的作者本人能改自己的;非作者非 ADMIN 只读(贴纸不是按钮、菜单隐藏、
//    直接打 BFF 也被 Memos 拒绝);ADMIN 任何笔记都能改(上面 1–4 全程用的就是 ADMIN 会话)
// 6) 375 窄屏:贴纸隐藏,菜单入口仍能打开 picker,且弹层不出视口
//
// 用法:
//   BASE=http://localhost:3040 node scripts/verify-phase35.mjs   # 全量验收(自带种子,结束必清理)
//   node scripts/verify-phase35.mjs --clean                     # 只清扫上次中断残留的种子数据
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3040";
const OUT = "docs/phase35/shots";
const CLEAN_ONLY = process.argv.includes("--clean");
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

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`);
};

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
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

/** 直接读上游 Memos 的原始 content,断言 meta 注释里的字段。 */
async function rawMeta(id) {
  const memo = await memos("GET", `/api/memos/${encodeURIComponent(id)}`);
  const m = /^<!--ll:([\s\S]*?)-->/.exec(memo.content);
  return { meta: m ? JSON.parse(m[1]) : {}, content: memo.content, creator: memo.creator };
}

const adminUser = (await memos("GET", "/api/auth/me")).user;

/* ---------- 种子(内容同时充当「残留识别签名」,两者不会漂移) ---------- */
const NOTE_A_BODY =
  "# 状态贴纸验收\n\n这张笔记用来验证右上角状态贴纸可以选择、保存。\n\n## 一段小标题\n\n正文保持系统字体,贴纸是外壳层的手绘件。";
const NOTE_B_BODY = "# 没有贴纸的一张\n\n从 ⋯ 菜单里「贴一张」,验证无贴纸入口。";
const NOTE_C_BODY = "# 演示用户自己的一张\n\n验证作者本人(非管理员)也能改自己笔记的贴纸。";
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// 验证过程中 meta 行会被改写(sticker 换态 / 删除),所以只认正文开头,meta 行可有可无。
const SEED_PATTERNS = [NOTE_A_BODY, NOTE_B_BODY, NOTE_C_BODY].map(
  (body) => new RegExp(`^(?:<!--ll:[^\\n]*-->\\n)?${escapeRe(body.slice(0, 30))}`),
);
const DEMO_USER_RE = /^p35demo\d{6}$/;

/**
 * 清扫本脚本产生的种子数据。只认两类,别的一律不碰:
 * - 管理员创建、正文开头与种子 A/B 逐字相同的笔记;
 * - p35demoNNNNNN 用户创建、正文开头与种子 C 逐字相同的笔记(作者用例的笔记)。
 * 以及 p35demoNNNNNN 用户本身。
 */
async function sweep() {
  const isSeed = (m) =>
    SEED_PATTERNS.some((re) => re.test(m.content)) &&
    (m.creator === adminUser.name || /^users\/p35demo\d{6}$/.test(m.creator ?? ""));
  const list = await memos("GET", "/api/memos?pageSize=200");
  const notes = (list.memos ?? []).filter(isSeed);
  const { users } = await memos("GET", "/api/users?pageSize=200");
  const demoUsers = (users ?? []).filter((u) => DEMO_USER_RE.test(u.username) && u.role !== "ADMIN");
  for (const m of notes) console.log(`  删除笔记 ${m.name}  ${m.createTime}  ${m.content.replace(/\n/g, " | ").slice(0, 48)}`);
  for (const u of demoUsers) console.log(`  删除用户 ${u.name}  ${u.createTime}`);
  for (const m of notes) await memos("DELETE", `/api/memos/${m.name.split("/").pop()}`);
  for (const u of demoUsers) await memos("DELETE", `/api/users/${u.username}`);
  return { notes: notes.map((m) => m.name), users: demoUsers.map((u) => u.name) };
}

if (CLEAN_ONLY) {
  const swept = await sweep();
  console.log(`已清扫:${swept.notes.length} 条笔记、${swept.users.length} 个用户`);
  process.exit(0);
}

const stamp = String(Date.now()).slice(-6);
const DEMO_USER = `p35demo${stamp}`;
const DEMO_PASS = "p35-demo-pass";

await memos("POST", "/api/users", { username: DEMO_USER, password: DEMO_PASS, displayName: "贴纸只读演示" });

const withSticker = await memos("POST", "/api/memos", {
  content: `<!--ll:{"sticker":"todo","pinned":true}-->\n${NOTE_A_BODY}`,
  visibility: "PRIVATE",
});
const blankSticker = await memos("POST", "/api/memos", {
  content: NOTE_B_BODY,
  visibility: "PRIVATE",
});
const WITH_ID = withSticker.name.split("/").pop();
const BLANK_ID = blankSticker.name.split("/").pop();

// 与 BFF 同格式的会话 cookie;ADMIN 的 PAT 也可直接当 JWT 用。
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
const demoCookie = await signinDemo();

/* ---------- 浏览器 ---------- */
const errors = [];
const hydration = [];
function watch(c) {
  c.on("Runtime.consoleAPICalled", (p) => {
    const text = (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ");
    if (p.type === "error" || p.type === "warning") {
      if (/Date\.now|blocking-prerender|prerender/i.test(text)) return; // 既有 PPR dev 警告
      errors.push(text);
    }
    if (/hydrat|did not match|server rendered|mismatch/i.test(text)) hydration.push(text);
  });
  c.on("Runtime.exceptionThrown", (p) =>
    errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
  );
}

async function hideDevOverlay(c) {
  await c
    .eval(`(() => {
      if (!document.getElementById("__p35_hide_dev")) {
        const s = document.createElement("style");
        s.id = "__p35_hide_dev";
        s.textContent = "nextjs-portal{display:none !important}";
        document.head.appendChild(s);
      }
    })()`)
    .catch(() => {});
}

const TRIGGER = 'button[data-slot="sticker-picker-trigger"]';
const PICKER = '[data-slot="sticker-picker-content"]';
const OPTION = '[data-slot="sticker-picker-option"]';
const LIST = '[data-slot="sticker-picker-list"]';
const MENU_TRIGGER = 'button[aria-label="更多操作"]';
const q = (s) => JSON.stringify(s);

/** 每个选项:格子宽、svg 实际尺寸、中心点命中的是不是自己(被裁 / 被盖住时中心点会命中别的元素)。 */
const OPTION_GEOMETRY = `(() => {
  const list = document.querySelector(${q(LIST)});
  const options = [...document.querySelectorAll(${q(OPTION)})];
  return {
    listOverflow: list ? list.scrollHeight - list.clientHeight : null,
    options: options.map((o) => {
      const svg = o.querySelector("svg");
      const r = o.getBoundingClientRect();
      const s = svg.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        label: o.getAttribute("aria-label"),
        active: o.hasAttribute("data-active"),
        cellW: Math.round(r.width),
        svgW: Math.round(s.width),
        svgH: Math.round(s.height),
        // 悬停 / 键盘光标项会被官方组件放大 110%,那一项不算压叠
        fits: o.hasAttribute("data-active") || (s.left >= r.left - 1 && s.right <= r.right + 1),
        hittable: hit === o || o.contains(hit),
      };
    }),
  };
})()`;

const shots = {};
const c = await launch({ width: 1440, height: 1200, port: 9951 });
watch(c);
async function parkMouse(browser = c) {
  await browser.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2, button: "none" });
}
async function setCookie(browser, value) {
  await browser.send("Network.setCookie", {
    name: "ll_session",
    value,
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });
}
async function clickText(selector, text) {
  const r = await c.eval(`(() => {
    const el = [...document.querySelectorAll(${q(selector)})].find((e) => e.textContent.trim() === ${q(text)});
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  if (!r) throw new Error(`找不到可点元素: ${selector} / ${text}`);
  await c.clickAt(r.x, r.y);
}
async function openPickerBySticker() {
  await c.waitFor(`!!document.querySelector(${q(TRIGGER)})`, { timeout: 8000 });
  await c.click(TRIGGER);
  await c.waitFor(`!!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
  await sleep(450); // 弹层入场动画
}
async function openPickAndChoose(label) {
  await openPickerBySticker();
  await c.click(`${OPTION}[aria-label="${label}"]`);
  await c.waitFor(`!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
}

let flowError = null;
try {
  await c.send("Network.enable");
  await setCookie(c, adminCookie);

  /* ===== 1. ADMIN:有贴纸 → 点击 → 弹层 ===== */
  await c.goto(`${BASE}/note/${WITH_ID}`, { waitMs: 3500 });
  await hideDevOverlay(c);
  await c.waitFor(`!!document.querySelector(${q(TRIGGER)})`, { timeout: 8000 });
  await sleep(600);
  shots.initial = await c.eval(`({
    sticker: document.querySelector("svg[data-sticker]")?.getAttribute("data-sticker") ?? null,
    aria: document.querySelector(${q(TRIGGER)})?.getAttribute("aria-label") ?? null,
    menuTrigger: !!document.querySelector(${q(MENU_TRIGGER)}),
  })`);
  check(
    "ADMIN:贴纸是按钮且显示当前状态(todo → exclamation-badge)",
    shots.initial?.sticker === "exclamation-badge" && /待办/.test(shots.initial?.aria ?? ""),
    JSON.stringify(shots.initial),
  );
  await parkMouse();
  await sleep(200);
  await c.screenshot(`${OUT}/1-sticker-button.png`);

  await openPickerBySticker();
  const geometry = await c.eval(OPTION_GEOMETRY);
  shots.picker = { count: geometry.options.length, labels: geometry.options.map((o) => o.label), listOverflow: geometry.listOverflow };
  const selected = await c.eval(
    `[...document.querySelectorAll(${q(OPTION)})].filter((o) => o.getAttribute("aria-selected") === "true").map((o) => o.getAttribute("aria-label"))`,
  );
  shots.picker.selected = selected;
  check("picker 打开:无贴纸 + 12 个状态 = 13 项", geometry.options.length === 13, JSON.stringify(shots.picker.labels));
  check("picker 含「无贴纸」选项", shots.picker.labels.includes("无贴纸"));
  check("picker 标出当前状态「待办」", selected.includes("待办"), JSON.stringify(selected));
  check(
    "13 项全部可见可点(列表无内滚动折叠,逐项中心点命中自己)",
    geometry.listOverflow <= 0 && geometry.options.every((o) => o.hittable),
    `listOverflow=${geometry.listOverflow} 未命中=${JSON.stringify(geometry.options.filter((o) => !o.hittable).map((o) => o.label))}`,
  );
  check(
    "宽印章按格子等比缩小,不压叠相邻项",
    geometry.options.every((o) => o.fits),
    JSON.stringify(geometry.options.map((o) => [o.label, o.cellW, o.svgW, o.svgH])),
  );
  await parkMouse();
  await sleep(200);
  await c.screenshot(`${OUT}/2-picker-open.png`);

  /* ===== 2. 选「完成」→ 保存 → 刷新后保持 ===== */
  await c.click(`${OPTION}[aria-label="完成"]`);
  await c.waitFor(`!!document.querySelector('svg[data-sticker="done"]')`, { timeout: 10000 });
  await sleep(700);
  const afterDone = await rawMeta(WITH_ID);
  check("选「完成」后 API meta.sticker=done", afterDone.meta.sticker === "done", JSON.stringify(afterDone.meta));
  check("保存保留其它 meta 字段(pinned)", afterDone.meta.pinned === true, JSON.stringify(afterDone.meta));
  await c.goto(`${BASE}/note/${WITH_ID}`, { waitMs: 3000 });
  await hideDevOverlay(c);
  await c.waitFor(`!!document.querySelector('svg[data-sticker="done"]')`, { timeout: 8000 });
  check("刷新后贴纸保持(done)", true);
  await parkMouse();
  await sleep(200);
  await c.screenshot(`${OUT}/3-changed-done.png`);

  /* ===== 3. 选「无贴纸」→ 删除 sticker,保留 pinned ===== */
  await openPickAndChoose("无贴纸");
  // router.refresh() 是异步的:等页面上的贴纸节点真正消失再断言。
  await c.waitFor(`!document.querySelector("svg[data-sticker]")`, { timeout: 10000 });
  const afterNone = await rawMeta(WITH_ID);
  check("选「无贴纸」后 meta.sticker 被删除", afterNone.meta.sticker === undefined, JSON.stringify(afterNone.meta));
  check("删除贴纸不影响 pinned", afterNone.meta.pinned === true, JSON.stringify(afterNone.meta));
  check("页面上不再有贴纸节点", !(await c.eval(`!!document.querySelector("svg[data-sticker]")`)));
  await parkMouse();
  await sleep(200);
  await c.screenshot(`${OUT}/4-removed-sticker.png`);

  /* ===== 4. 无贴纸笔记:⋯ 菜单「贴一张」→ 同一个 picker ===== */
  await c.goto(`${BASE}/note/${BLANK_ID}`, { waitMs: 3500 });
  await hideDevOverlay(c);
  await c.waitFor(`!!document.querySelector(${q(MENU_TRIGGER)})`, { timeout: 8000 });
  await c.click(MENU_TRIGGER);
  await sleep(400);
  shots.menu = await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim())`);
  check("无贴纸笔记的 ⋯ 菜单含「贴一张」", shots.menu.includes("贴一张"), JSON.stringify(shots.menu));
  await parkMouse();
  await sleep(150);
  await c.screenshot(`${OUT}/5-menu-paste-entry.png`);

  await clickText('[role="menuitem"]', "贴一张");
  await c.waitFor(`!!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
  await sleep(450);
  const viaMenu = await c.eval(OPTION_GEOMETRY);
  check(
    "菜单入口打开同一个 picker,13 项同样全部可见可点",
    viaMenu.options.length === 13 && viaMenu.listOverflow <= 0 && viaMenu.options.every((o) => o.hittable),
    `listOverflow=${viaMenu.listOverflow}`,
  );
  await c.click(`${OPTION}[aria-label="紧急"]`);
  await c.waitFor(`!!document.querySelector('svg[data-sticker="stamp-urgent"]')`, { timeout: 10000 });
  const afterUrgent = await rawMeta(BLANK_ID);
  check("菜单入口贴「紧急」写入 meta.sticker=urgent", afterUrgent.meta.sticker === "urgent", JSON.stringify(afterUrgent.meta));
  await parkMouse();
  await sleep(300);
  await c.screenshot(`${OUT}/6-blank-picked-urgent.png`);

  /* ===== 5. 权限之一:非管理员的作者本人,能改自己笔记的贴纸 ===== */
  // 这条笔记由演示用户自己创建,走的是 canManageSticker 的「作者」分支(非 ADMIN)。
  const demoSession = await app("GET", "/api/auth/session", null, demoCookie);
  check("演示用户已登录且不是 ADMIN", demoSession.json?.user?.role === "USER", JSON.stringify(demoSession.json?.user?.role));
  const own = await app("POST", "/api/memos", { content: NOTE_C_BODY }, demoCookie);
  if (own.status !== 201) throw new Error(`创建演示用户笔记失败: ${own.status} ${JSON.stringify(own.json)}`);
  const OWN_ID = own.json.note.id;
  const ownRaw = await rawMeta(OWN_ID);
  check("演示用户的笔记记在其本人名下", ownRaw.creator === demoSession.json?.user?.name, `${ownRaw.creator} vs ${demoSession.json?.user?.name}`);
  await setCookie(c, demoCookie);
  await c.goto(`${BASE}/note/${OWN_ID}`, { waitMs: 3500 });
  await hideDevOverlay(c);
  await c.waitFor(`!!document.querySelector(${q(MENU_TRIGGER)})`, { timeout: 8000 });
  shots.author = await c.eval(`({ hasTrigger: !!document.querySelector(${q(TRIGGER)}), hasMenu: !!document.querySelector(${q(MENU_TRIGGER)}) })`);
  check("作者本人(非 ADMIN):⋯ 菜单可见、贴纸控件可管理", shots.author.hasTrigger && shots.author.hasMenu, JSON.stringify(shots.author));
  await c.click(MENU_TRIGGER);
  await sleep(400);
  await clickText('[role="menuitem"]', "贴一张");
  await c.waitFor(`!!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
  await sleep(450);
  await parkMouse();
  await sleep(150);
  // 截图编号沿用既有文件名(整套覆盖重写),作者用例插在第 6、7 张之间。
  await c.screenshot(`${OUT}/6b-author-nonadmin-picker.png`);
  await c.click(`${OPTION}[aria-label="灵感"]`);
  await c.waitFor(`!!document.querySelector('svg[data-sticker="thinking-face"]')`, { timeout: 10000 });
  const afterOwn = await rawMeta(OWN_ID);
  check("作者本人:经菜单贴「灵感」写入 meta.sticker=idea", afterOwn.meta.sticker === "idea", JSON.stringify(afterOwn.meta));
  // 再点贴纸本身换回「无贴纸」—— 作者分支下,贴纸按钮这条主路径也要通。
  await openPickAndChoose("无贴纸");
  await c.waitFor(`!document.querySelector("svg[data-sticker]")`, { timeout: 10000 });
  const afterOwnNone = await rawMeta(OWN_ID);
  check("作者本人:点贴纸选「无贴纸」删除 meta.sticker", afterOwnNone.meta.sticker === undefined, JSON.stringify(afterOwnNone.meta));

  /* ===== 5. 权限之二:普通用户看别人的笔记,贴纸只读 ===== */
  await setCookie(c, demoCookie);
  await c.goto(`${BASE}/note/${BLANK_ID}`, { waitMs: 3500 });
  await hideDevOverlay(c);
  await sleep(1400);
  shots.readonly = await c.eval(`(() => {
    const svg = document.querySelector("svg[data-sticker]");
    const r = svg?.getBoundingClientRect();
    return {
      sticker: svg?.getAttribute("data-sticker") ?? null,
      stickerVisible: !!r && r.width > 0 && getComputedStyle(svg).display !== "none",
      hasTrigger: !!document.querySelector(${q(TRIGGER)}),
      hasMenuTrigger: !!document.querySelector(${q(MENU_TRIGGER)}),
      title: svg?.closest("span")?.getAttribute("title") ?? null,
    };
  })()`);
  check(
    "只读视图仍显示贴纸",
    shots.readonly?.sticker === "stamp-urgent" && shots.readonly?.stickerVisible,
    JSON.stringify(shots.readonly),
  );
  check("非作者非 ADMIN:贴纸不是按钮(无 picker 触发器)", !shots.readonly?.hasTrigger, JSON.stringify(shots.readonly));
  check("非作者非 ADMIN:⋯ 菜单隐藏", !shots.readonly?.hasMenuTrigger);
  check("只读贴纸带只读提示", /仅作者或管理员/.test(shots.readonly?.title ?? ""));
  // 真点一下贴纸中心,确认没有弹层
  const center = await c.eval(
    `(() => { const svg = document.querySelector("svg[data-sticker]"); if (!svg) return null; const r = svg.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  if (center) await c.clickAt(center.x, center.y);
  await sleep(500);
  check("只读用户点击贴纸无反应(无 picker)", !(await c.eval(`!!document.querySelector(${q(PICKER)})`)));
  await parkMouse();
  await sleep(200);
  await c.screenshot(`${OUT}/7-readonly.png`);

  // 直接打 BFF:即使绕过 UI,也要被 Memos 按 session 拒绝
  const forbidden = await app("PATCH", `/api/memos/${BLANK_ID}`, { meta: { sticker: "done" } }, demoCookie);
  const stillUrgent = await rawMeta(BLANK_ID);
  check(
    "非作者直接 PATCH 被拒(非 2xx),且 meta 未被改写",
    forbidden.status >= 400 && stillUrgent.meta.sticker === "urgent",
    `status=${forbidden.status} ${JSON.stringify(forbidden.json)} meta=${JSON.stringify(stillUrgent.meta)}`,
  );

  /* ===== 6. ADMIN:有贴纸时菜单是「更换贴纸」 ===== */
  await setCookie(c, adminCookie);
  await c.goto(`${BASE}/note/${BLANK_ID}`, { waitMs: 3000 });
  await hideDevOverlay(c);
  await c.waitFor(`!!document.querySelector(${q(MENU_TRIGGER)})`, { timeout: 8000 });
  await c.click(MENU_TRIGGER);
  await sleep(400);
  shots.replaceMenu = await c.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim())`);
  check("有贴纸时菜单文案为「更换贴纸」", shots.replaceMenu.includes("更换贴纸"), JSON.stringify(shots.replaceMenu));
  await clickText('[role="menuitem"]', "更换贴纸");
  await c.waitFor(`!!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
  await sleep(450);
  await parkMouse();
  await sleep(150);
  await c.screenshot(`${OUT}/8-menu-replace.png`);
} catch (e) {
  flowError = e;
  console.error(`\n流程中断:${e?.message ?? e}`);
} finally {
  await c.close();
}

/* ========== 7. 375 窄屏:贴纸隐藏,菜单入口仍可用,弹层不出视口 ========== */
const c2 = await launch({ width: 375, height: 812, port: 9952 });
watch(c2);
try {
  await c2.send("Network.enable");
  await setCookie(c2, adminCookie);
  await c2.goto(`${BASE}/note/${BLANK_ID}`, { waitMs: 3500 });
  await hideDevOverlay(c2);
  await c2.waitFor(`!!document.querySelector(${q(MENU_TRIGGER)})`, { timeout: 8000 });
  // 注意:触发器用的是 visibility:hidden(不绘制、不可点、不进 Tab 顺序),元素仍有布局盒,
  // 所以可见性必须看计算样式,不能只看宽度。
  const narrowBefore = await c2.eval(`(() => {
    const svg = document.querySelector("svg[data-sticker]");
    const cs = svg ? getComputedStyle(svg) : null;
    const t = document.querySelector(${q(TRIGGER)})?.getBoundingClientRect();
    return {
      stickerVisible: !!svg && svg.getBoundingClientRect().width > 0 && cs.visibility !== "hidden" && cs.display !== "none",
      triggerVisibility: cs?.visibility ?? null,
      triggerW: t ? Math.round(t.width) : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  })()`);
  check(
    "375:状态贴纸不可见(数量纪律:只在宽屏出现),且无横向溢出",
    !narrowBefore.stickerVisible && narrowBefore.overflowX <= 0,
    JSON.stringify(narrowBefore),
  );
  await c2.click(MENU_TRIGGER);
  await sleep(400);
  await c2.eval(`(() => {
    const el = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent.trim() === "更换贴纸");
    const r = el.getBoundingClientRect();
    window.__p35 = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  const at = await c2.eval("window.__p35");
  await c2.clickAt(at.x, at.y);
  await c2.waitFor(`!!document.querySelector(${q(PICKER)})`, { timeout: 6000 });
  await sleep(450);
  const narrow = await c2.eval(`(() => {
    const r = document.querySelector(${q(PICKER)}).getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), w: innerWidth, h: innerHeight };
  })()`);
  check(
    "375:菜单入口打开 picker,弹层完整落在视口内",
    narrow.left >= 0 && narrow.right <= narrow.w && narrow.top >= 0 && narrow.bottom <= narrow.h,
    JSON.stringify(narrow),
  );
  await parkMouse(c2);
  await sleep(200);
  await c2.screenshot(`${OUT}/9-375-picker.png`);
} catch (e) {
  flowError = flowError ?? e;
  console.error(`\n窄屏流程中断:${e?.message ?? e}`);
} finally {
  await c2.close();
}

/* ---------- 判定:控制台 ---------- */
check("无 console error", errors.length === 0, errors.slice(0, 4).join(" | "));
check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 4).join(" | "));
check("验收流程无中断(未抛异常)", !flowError, flowError ? String(flowError.message ?? flowError) : "");

/* ---------- 清理:按签名扫,所以中途失败也不会留尾巴 ---------- */
let swept = null;
try {
  swept = await sweep();
} catch (e) {
  check("种子数据已清理", false, String(e?.message ?? e));
}
check("种子数据已清理(3 条笔记 + 1 个演示用户)", !!swept && swept.notes.length >= 3 && swept.users.length >= 1, JSON.stringify(swept));

writeFileSync(
  `${OUT}/report.json`,
  JSON.stringify({ withNote: WITH_ID, blankNote: BLANK_ID, demoUser: DEMO_USER, shots, errors: errors.slice(0, 8), hydration, swept, results }, null, 2),
);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
process.exit(failed.length ? 1 : 0);
