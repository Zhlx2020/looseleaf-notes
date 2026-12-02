// Phase 51 验收 —— 笔记贴纸选择器接入完整 Looseleaf 官方贴纸目录 + 持久化。
import { launch, sleep } from "./cdp.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = JSON.parse(readFileSync(process.env.PHASE51_STATE ?? join(process.env.TEMP, "phase51-state.json"), "utf8"));
const BASE = process.env.APP_BASE ?? state.base;
const SHOTS = "docs/phase51/shots";
const PORT = 9342;
const PICK = process.env.PICK_STICKER ?? "sun-shades"; // 选一枚官方目录里的贴纸

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function openPicker(browser) {
  // 详情页右上角的 ⋯ 菜单 → 「贴一张 / 更换贴纸」
  // (菜单按钮要等权限判定完(作者/ADMIN)才出现 —— 加载中时整组是等尺寸空位)
  await browser.waitFor(`document.querySelector('[aria-label="更多操作"]') !== null`, { timeout: 20000 });
  await browser.click('[aria-label="更多操作"]');
  await sleep(400);
  await browser.eval(`(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => /贴一张|更换贴纸/.test(el.textContent || ""));
    if (!item) throw new Error("菜单里没有贴纸入口");
    item.click();
    return true;
  })()`);
  await browser.waitFor(`document.querySelector('[data-slot="sticker-picker-option"]') !== null`, { timeout: 20000 });
  await sleep(600);
}

async function main() {
  const browser = await launch({ width: 1440, height: 1000, port: PORT, hideScrollbars: false });
  await browser.send("Network.enable");

  // 走真实登录页拿新会话(Memos 的 JWT 只有 15 分钟有效,不能只靠早先种下的 cookie)
  await browser.goto(`${BASE}/signin`, { waitMs: 2000 });
  await browser.waitFor(`document.querySelector('input[name="username"]') !== null`);
  await browser.eval(`(() => {
    const set = (el, v) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set(document.querySelector('input[name="username"]'), ${JSON.stringify(state.username)});
    set(document.querySelector('input[name="password"]'), ${JSON.stringify(state.password)});
    return true;
  })()`);
  await sleep(300);
  await browser.eval(`document.querySelector('form button[type="submit"]').click()`);
  await browser.waitFor(`!location.pathname.startsWith("/signin")`, { timeout: 20000 });
  const session = await browser.eval(`fetch("/api/auth/session", { cache: "no-store" }).then((r) => r.json()).then((d) => d?.user ?? null)`);
  check("贴纸:登录成功(自注册账号,非管理员)", session?.username === state.username && String(session?.role).toUpperCase() !== "ADMIN", JSON.stringify(session));

  await browser.goto(`${BASE}/note/${state.noteId}`, { waitMs: 2500 });
  await browser.waitFor(`document.querySelector(".ll-note-prose h2") !== null`);

  /* ---------- 1. 打开 picker,数一数官方目录 ---------- */
  const t0 = Date.now();
  await openPicker(browser);
  const openMs = Date.now() - t0;

  const picker = await browser.eval(`(() => {
    const opts = [...document.querySelectorAll('[data-slot="sticker-picker-option"]')];
    const cats = [...document.querySelectorAll('[data-slot="sticker-picker-categories"] button')].map((b) => b.textContent.trim());
    return {
      optionCount: opts.length,
      categories: cats,
      firstLabels: opts.slice(0, 3).map((o) => o.getAttribute("aria-label")),
      hasNone: opts.some((o) => o.getAttribute("aria-label") === "无贴纸"),
    };
  })()`);
  check("贴纸选择器:选项覆盖官方目录(≥90 枚)", picker.optionCount >= 90, `count=${picker.optionCount}, 打开耗时 ${openMs}ms`);
  check("贴纸选择器:有「无贴纸」移除项", picker.hasNone, JSON.stringify(picker.firstLabels));
  check("贴纸选择器:分类条是中文", picker.categories.some((c) => /状态与指针|太空与天气|徽章与印章/.test(c)), JSON.stringify(picker.categories));
  await browser.screenshot(`${SHOTS}/sticker-picker.png`);

  /* ---------- 2. 搜索并选中一枚官方贴纸 ---------- */
  await browser.eval(`(() => {
    const input = document.querySelector('[data-slot="sticker-picker-content"] input[role="combobox"]');
    if (!input) throw new Error("找不到搜索框");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "${PICK.replace(/-/g, " ")}");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  await sleep(700);
  const found = await browser.eval(`(() => {
    const opts = [...document.querySelectorAll('[data-slot="sticker-picker-option"]')];
    return { count: opts.length, labels: opts.map((o) => o.getAttribute("aria-label")) };
  })()`);
  check("贴纸选择器:搜索能筛出目标贴纸", found.count >= 1 && found.labels.some((l) => /sun shades/i.test(l ?? "")), JSON.stringify(found.labels));

  await browser.eval(`(() => {
    const opt = [...document.querySelectorAll('[data-slot="sticker-picker-option"]')].find((o) => /sun shades/i.test(o.getAttribute("aria-label") || ""));
    if (!opt) throw new Error("找不到 Sun shades 选项");
    opt.click();
    return true;
  })()`);
  await sleep(2500);

  /* ---------- 3. 持久化:服务端 meta + 页面渲染 ---------- */
  const persisted = await (await fetch(`${BASE}/api/memos/${state.noteId}`, { headers: { cookie: state.cookie } })).json();
  check(
    "贴纸:meta.stickerName 已落库",
    persisted?.note?.meta?.stickerName === PICK,
    JSON.stringify(persisted?.note?.meta),
  );
  check("贴纸:旧的语义状态字段已清掉", !persisted?.note?.meta?.sticker, JSON.stringify(persisted?.note?.meta));

  await browser.goto(`${BASE}/note/${state.noteId}`, { waitMs: 2500 });
  const rendered = await browser.eval(`(() => {
    const s = document.querySelector('svg[data-sticker]');
    return { sticker: s ? s.getAttribute("data-sticker") : null, label: s ? s.getAttribute("aria-label") : null };
  })()`);
  check("贴纸:刷新后仍渲染同一枚贴纸", rendered.sticker === PICK, JSON.stringify(rendered));
  await browser.screenshot(`${SHOTS}/sticker-applied.png`);

  /* ---------- 4. 「无贴纸」移除 ---------- */
  // 现在贴纸可见(宽屏),直接点贴纸打开 picker
  await browser.click('svg[data-sticker]');
  await browser.waitFor(`document.querySelector('[data-slot="sticker-picker-option"]') !== null`, { timeout: 20000 });
  await sleep(500);
  await browser.eval(`(() => {
    const opt = [...document.querySelectorAll('[data-slot="sticker-picker-option"]')].find((o) => o.getAttribute("aria-label") === "无贴纸");
    if (!opt) throw new Error("找不到「无贴纸」选项");
    opt.click();
    return true;
  })()`);
  await sleep(2500);
  const cleared = await (await fetch(`${BASE}/api/memos/${state.noteId}`, { headers: { cookie: state.cookie } })).json();
  check(
    "贴纸:「无贴纸」清空 meta",
    !cleared?.note?.meta?.stickerName && !cleared?.note?.meta?.sticker,
    JSON.stringify(cleared?.note?.meta),
  );

  /* ---------- 5. 权限边界:自注册用户不得有任何管理权 ---------- */
  const who = await browser.eval(`fetch("/api/auth/session", { cache: "no-store" }).then((r) => r.json()).then((d) => d?.user ?? null)`);
  check("权限:自注册账号不是管理员", String(who?.role ?? "").toUpperCase() !== "ADMIN", JSON.stringify(who));
  const spaces = await browser.eval(`fetch("/api/spaces", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "普通用户越权建册" }) }).then((r) => r.status)`);
  check("权限:普通账号建分册被拒(非管理员无管理权)", spaces === 403, `POST /api/spaces → HTTP ${spaces}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error("验收脚本异常:", e);
  process.exit(1);
});
