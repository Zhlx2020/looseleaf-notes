// Phase 33 追加任务验收:侧栏官方日历 → 点击日期筛选(服务端 CEL)+ 再点取消 + sticky。
// 用法:BASE=http://localhost:3038 node scripts/verify-phase33-calendar.mjs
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

async function memos(method, path, body) {
  const res = await fetch(MEMOS + path, {
    method,
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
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

const MARK = "p33cal";
const DAY_A = "2026-11-20";
const DAY_B = "2026-11-21";
const DAY_EMPTY = "2026-10-05";

/* ---------- 准备样本:不同创建日期的笔记 ---------- */
async function findTestMemos() {
  const r = await memos("GET", `/api/memos?filter=${encodeURIComponent("parent == null")}&pageSize=200`);
  return (r.memos ?? []).filter((m) => m.content.includes(MARK));
}

// 幂等:清掉上次运行遗留的测试笔记(只认内容里的 p33cal 标记)。
for (const m of await findTestMemos()) {
  await memos("DELETE", `/api/memos/${m.name.split("/").pop()}`);
}

const seed = async (label, createTime) => {
  const m = await memos("POST", "/api/memos", {
    content: `# p33日历${label}\n\n${MARK} 日历筛选验收样本。`,
    visibility: "PRIVATE",
    createTime,
  });
  return m.name.split("/").pop();
};
const seededIds = [
  await seed("A", "2026-11-20T02:00:00Z"),
  await seed("B", "2026-11-20T06:00:00Z"),
  await seed("C", "2026-11-21T02:00:00Z"),
];

/* ---------- 浏览器 ---------- */
const c = await launch({ width: 1440, height: 1000, port: 9444 });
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

const listInfo = `(() => {
  const cards = [...document.querySelectorAll('a[href^="/note/"]')].filter((a) => /^\\/note\\/[A-Za-z0-9]{8,}$/.test(a.getAttribute("href") || ""));
  return {
    count: cards.length,
    header: document.querySelector("section > h2")?.textContent?.trim() ?? "",
    body: document.body.innerText,
    url: location.pathname + location.search,
    nextHref: document.querySelector('a[aria-label="下一页"]')?.getAttribute("href") ?? null,
  };
})()`;

const waitList = (predicate, timeout = 12000) => c.waitFor(`(() => { return (${predicate}); })()`, { timeout });

try {
  await c.send("Network.setCookie", {
    name: "ll_session",
    value: adminCookie,
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });

  /* ===== 1. 日历出现在侧栏 ===== */
  await c.goto(`${BASE}/`, { waitMs: 4500 });
  await c.waitFor(`!!document.querySelector('[data-slot="calendar"]')`, { timeout: 15000 });
  await sleep(1200);
  const initial = await c.eval(`(() => {
    const cal = document.querySelector('[data-slot="calendar"]');
    const nav = document.querySelector('nav[aria-label="分册"]');
    const r = cal.getBoundingClientRect();
    const nr = nav.getBoundingClientRect();
    return {
      calendar: !!cal,
      insideSidebar: nav.contains(cal),
      calendarWidth: Math.round(r.width),
      sidebarWidth: Math.round(nr.width),
      caption: cal.querySelector('[data-slot="calendar"] , [class*="caption"]')?.textContent?.trim() ?? "",
      dayButtons: cal.querySelectorAll("button[data-day]").length,
      dayFont: getComputedStyle(cal.querySelector("button[data-day]")).fontFamily,
    };
  })()`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/3-home-calendar.png`);
  check("侧栏出现官方日历", initial.calendar && initial.insideSidebar);
  check("日历宽度不超出侧栏", initial.calendarWidth <= initial.sidebarWidth, `${initial.calendarWidth}/${initial.sidebarWidth}`);
  check("日历渲染当月日期按钮", initial.dayButtons >= 28, `days=${initial.dayButtons}`);
  check("日期数字使用系统字体(非 font-script)", !/Kevin|script|cursive/i.test(initial.dayFont), initial.dayFont);

  /* ===== 2. 直接进入 11-20:服务端只返回当天 2 条 ===== */
  await c.goto(`${BASE}/?date=${DAY_A}`, { waitMs: 4500 });
  await waitList(`document.body.innerText.includes("p33日历A")`);
  await sleep(800);
  const day20 = await c.eval(listInfo);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/4-date-filtered.png`);
  check("11 月 20 日:卡片数 = 2", day20.count === 2, `count=${day20.count}`);
  check("11 月 20 日:含 A、B,不含 C", day20.body.includes("p33日历A") && day20.body.includes("p33日历B") && !day20.body.includes("p33日历C"));
  check("列表标题标出日期", day20.header.includes("11 月 20 日"), day20.header);

  /* ===== 3. 点击 11-21:筛选切到第二天(服务端重查) ===== */
  await c.click(`button[data-day="${DAY_B}"]`);
  await c.waitFor(`location.search.includes("date=${DAY_B}")`, { timeout: 10000 });
  await waitList(`document.body.innerText.includes("p33日历C")`);
  await sleep(800);
  const day21 = await c.eval(listInfo);
  check("点击 11-21:URL 带 date", day21.url.includes(`date=${DAY_B}`), day21.url);
  check("点击 11-21:只剩 C 一条", day21.count === 1 && day21.body.includes("p33日历C") && !day21.body.includes("p33日历B"), `count=${day21.count}`);
  check("11 月 21 日标题", day21.header.includes("11 月 21 日"), day21.header);

  /* ===== 4. 再点已选日期:取消筛选 ===== */
  await c.click(`button[data-day="${DAY_B}"]`);
  await c.waitFor(`!location.search.includes("date=")`, { timeout: 10000 });
  // 取消筛选后回到全量列表(按创建时间倒序,11 月的种子笔记不保证在第 1 页),
  // 只要求列表重新变长,不再以某条具体笔记作为等待条件。
  await c.waitFor(
    `(() => [...document.querySelectorAll('a[href^="/note/"]')].filter((a) => /^\\/note\\/[A-Za-z0-9]{8,}$/.test(a.getAttribute("href") || "")).length > 2)()`,
    { timeout: 10000 },
  );
  await sleep(600);
  const cleared = await c.eval(listInfo);
  check("再点同日:URL 去掉 date", !cleared.url.includes("date="), cleared.url);
  check("再点同日:列表恢复(>2 条)", cleared.count > 2, `count=${cleared.count}`);
  check("再点同日:标题不再标日期", !/月\s*\d+\s*日/.test(cleared.header), cleared.header);

  /* ===== 5. 点击今天(当前月)+ 分页保留 date ===== */
  // 重新整页进入:defaultMonth 只在首次挂载生效,清掉日期后内部月份仍停在 11 月。
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.waitFor(`!!document.querySelector('[data-slot="calendar"]')`, { timeout: 10000 });
  await sleep(600);
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  await c.click(`button[data-day="${iso}"]`);
  await c.waitFor(`location.search.includes("date=${iso}")`, { timeout: 10000 });
  await sleep(1500);
  const todayInfo = await c.eval(listInfo);
  check("点击今天:URL 带当天日期", todayInfo.url.includes(`date=${iso}`), todayInfo.url);
  check("点击今天:列表非空", todayInfo.count > 0, `count=${todayInfo.count}`);
  check(
    "分页链接保留日期筛选",
    todayInfo.nextHref === null || todayInfo.nextHref.includes(`date=${iso}`),
    String(todayInfo.nextHref),
  );
  await c.click(`button[data-day="${iso}"]`);
  await c.waitFor(`!location.search.includes("date=")`, { timeout: 10000 });
  await sleep(600);

  /* ===== 6. 无笔记的日期:空态 + 清除入口 ===== */
  await c.goto(`${BASE}/?date=${DAY_EMPTY}`, { waitMs: 4000 });
  await waitList(`document.body.innerText.includes("这一天还没有笔记")`);
  await sleep(600);
  const emptyDay = await c.eval(`({
    text: document.body.innerText,
    clearHref: [...document.querySelectorAll("a")].find((a) => a.textContent.includes("清除日期筛选"))?.getAttribute("href") ?? null,
  })`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/5-date-empty.png`);
  check("空日期:显示「这一天还没有笔记」", emptyDay.text.includes("这一天还没有笔记"));
  check("空日期:提供清除筛选入口", emptyDay.clearHref === "/", String(emptyDay.clearHref));

  await c.eval(`(() => {
    const a = [...document.querySelectorAll("a")].find((x) => x.textContent.includes("清除日期筛选"));
    if (!a) return false;
    a.click();
    return true;
  })()`);
  await c.waitFor(`!location.search.includes("date=")`, { timeout: 10000 });
  await sleep(1200);

  /* ===== 7. sticky:滚动后日历仍在视口内、位置不变 ===== */
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.waitFor(`!!document.querySelector('[data-slot="calendar"]')`, { timeout: 10000 });
  await sleep(800);
  const topBefore = await c.eval(`Math.round(document.querySelector('[data-slot="calendar"]').getBoundingClientRect().top)`);
  await c.eval(`window.scrollTo(0, 900)`);
  await sleep(500);
  const sticky = await c.eval(`(() => {
    const r = document.querySelector('[data-slot="calendar"]').getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), scrollY: Math.round(window.scrollY) };
  })()`);
  await hideDevOverlay();
  await c.screenshot(`${OUT}/6-sticky-scrolled.png`);
  // 首页列表用内部 ScrollArea 时页面可滚高度有限,377px 已足以验证 sticky。
  check("页面确实滚动", sticky.scrollY > 300, `scrollY=${sticky.scrollY}`);
  check("滚动后日历仍黏在侧栏原位置", Math.abs(sticky.top - topBefore) <= 2, `before=${topBefore} after=${sticky.top}`);
  check("滚动后日历底部仍在视口内", sticky.bottom <= 1000, `bottom=${sticky.bottom}`);

  /* ===== 8. SSR 断言:日期过滤发生在服务端 ===== */
  const htmlRes = await fetch(`${BASE}/?date=${DAY_A}`, { headers: { Cookie: `ll_session=${adminCookie}` } });
  const html = await htmlRes.text();
  check(
    "SSR:服务端渲染的结果只含 11-20 的笔记",
    html.includes("p33日历A") && html.includes("p33日历B") && !html.includes("p33日历C"),
  );

  /* ===== 9. 控制台 ===== */
  const realErrors = errors.filter((e) => !/unstable value `?Date\.now\(\)`?/.test(e));
  check("无 console error(忽略既有 dev 冷预渲染警告)", realErrors.length === 0, realErrors.slice(0, 4).join(" | "));
  check("无 hydration 警告", hydration.length === 0, hydration.slice(0, 4).join(" | "));

  writeFileSync(
    `${OUT}/calendar-report.json`,
    JSON.stringify({ initial, day20, day21, cleared, todayInfo, emptyDay, sticky, errors, hydration, results }, null, 2),
  );
} finally {
  await c.close();
}

/* ---------- 清理:只删本轮种子笔记 ---------- */
for (const id of seededIds) {
  await memos("DELETE", `/api/memos/${id}`).catch(() => {});
}
const leftover = await findTestMemos();
check("清理:种子笔记已删除", leftover.length === 0, `${leftover.length} left`);

console.log(JSON.stringify({ results }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);
