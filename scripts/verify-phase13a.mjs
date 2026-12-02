// Phase 13a: 首页去重(搜索/写一份)、侧栏固定件、0 条分册可达性 —— 真实浏览器回归。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P13A_BASE ?? "http://localhost:3013";
const BOOK_UUID = process.env.P13A_BOOK ?? "f008a07c-c792-4320-86e1-f6b31c40aaa7"; // 「手绘笔记」(0 条)
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const c = await launch({ width: 1440, height: 1100, port: 9353 });
const errors = [];
c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

try {
  /* ---------- A1 搜索收敛 ---------- */
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  await c.waitFor(`!!document.querySelector('header input[type="search"]')`);

  const searchCount = await c.eval(`document.querySelectorAll('main input[type="search"]').length`);
  ok("全页只有一份搜索框", searchCount === 1, `count=${searchCount}`);

  const inTopbar = await c.eval(`!!document.querySelector('header input[type="search"]')`);
  ok("搜索框在顶栏", inTopbar);

  const placeholder = await c.eval(`document.querySelector('header input[type="search"]').placeholder`);
  ok("全部视图 placeholder", placeholder === "搜索全部笔记…", placeholder);

  const topbarWrite = await c.eval(`!!document.querySelector('header a[href="/note/new"]')`);
  ok("顶栏「写一张」按钮已删", !topbarWrite);

  const newCardCount = await c.eval(`document.querySelectorAll('[aria-label="写一张新笔记"]').length`);
  ok("新建入口只剩置顶空白卡", newCardCount === 1, `count=${newCardCount}`);

  // 真实输入 → 防抖 → URL q= → 服务端过滤
  await c.click('header input[type="search"]');
  await c.send("Input.insertText", { text: "第一张" });
  await c.waitFor(`location.search.includes('q=')`, { timeout: 15000 });
  await sleep(1500); // 等列表流式更新
  ok("输入提交进 URL", await c.eval(`new URLSearchParams(location.search).get('q') === '第一张'`));
  const qParam = await c.eval(`new URLSearchParams(location.search).get('q')`);
  ok("搜索词=第一张 已送到服务端", qParam === "第一张");
  const filteredEmpty = await c.eval(`document.body.textContent.includes('没有匹配的笔记')`);
  ok("搜索有结果(种子笔记命中)", !filteredEmpty);
  await c.screenshot("docs/phase13a/shots/1-home-dedupe.png");

  // × 清空 → q 从 URL 移除,输入框跟着清
  await c.click('button[aria-label="清空搜索"]');
  await sleep(1500);
  ok("清空后 q 从 URL 移除", await c.eval(`new URLSearchParams(location.search).get('q') === null`));
  ok("清空后输入框为空", await c.eval(`document.querySelector('header input[type="search"]').value === ''`));

  // Ctrl K → 聚焦搜索框
  await c.eval(`document.activeElement?.blur()`);
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 });
  await sleep(200);
  ok("Ctrl K 聚焦顶栏搜索框", await c.eval(`document.activeElement === document.querySelector('header input[type="search"]')`));

  /* ---------- A2 侧栏固定件 ---------- */
  await c.eval(`document.activeElement?.blur()`);
  const clips = await c.eval(`document.querySelectorAll('[aria-label="分册"] svg[data-slot="fastener"][data-kind="binder-clip"]').length`);
  ok("长尾夹全部移除", clips === 0, `count=${clips}`);
  const tapesInSidebar = await c.eval(`document.querySelectorAll('[aria-label="分册"] svg[data-slot="tape"]').length`);
  ok("侧栏只有「全部」一条短胶带", tapesInSidebar === 1, `count=${tapesInSidebar}`);
  const tapeInAllTab = await c.eval(`(() => { const nav = document.querySelector('[aria-label="分册"]'); const first = nav.querySelector('[data-slot="paper"]'); return !!first.querySelector('svg[data-slot="tape"]'); })()`);
  ok("短胶带在「全部」签上", tapeInAllTab);
  await c.screenshot("docs/phase13a/shots/2-sidebar-tape.png");

  /* ---------- A3 分册可达性 ---------- */
  // 0 条笔记的「手绘笔记」分册:点击 → 进入其空视图,签头显示分册名,空态明确
  await c.eval(`(() => { const btns = [...document.querySelectorAll('[aria-label="分册"] button')]; btns.find(b => b.textContent.includes('手绘笔记')).click(); })()`);
  await c.waitFor(`location.search.includes('view=${BOOK_UUID}')`, { timeout: 15000 });
  await sleep(1500);
  ok("0 条分册点击 → 进入其视图", await c.eval(`new URLSearchParams(location.search).get('view') === '${BOOK_UUID}'`));
  ok("签头显示分册名", await c.eval(`document.querySelector('main h2')?.textContent.includes('手绘笔记')`));
  // Phase 13a 补丁后空分册文案改为「「分册名」还是空的」,并使用官方 Empty 结构
  ok(
    "0 条分册有空态反馈",
    await c.eval(`document.body.textContent.includes('还是空的') && !!document.querySelector('[data-slot="empty"]')`),
  );
  ok("分册视图 placeholder 联动", await c.eval(`document.querySelector('header input[type="search"]').placeholder === '在这个分册里搜索…'`));
  ok("选中签 aria-current", await c.eval(`(() => { const btns = [...document.querySelectorAll('[aria-label="分册"] button')]; return btns.find(b => b.textContent.includes('手绘笔记'))?.getAttribute('aria-current') === 'page'; })()`));
  await c.screenshot("docs/phase13a/shots/3-book-empty.png");

  // 分册内搜索仍限本分册(0 条 → 没有匹配的笔记)
  await c.click('header input[type="search"]');
  await c.send("Input.insertText", { text: "第一张" });
  await c.waitFor(`location.search.includes('view=${BOOK_UUID}') && location.search.includes('q=')`, { timeout: 15000 });
  await sleep(1500);
  ok("分册内搜索 URL 带 view", await c.eval(`new URLSearchParams(location.search).get('view') === '${BOOK_UUID}' && new URLSearchParams(location.search).get('q') === '第一张'`));
  ok("分册内搜索无命中(0 条)", await c.eval(`document.body.textContent.includes('没有匹配的笔记')`));
  await c.click('button[aria-label="清空搜索"]');
  await sleep(1200);

  // 回「全部」,再验「散页」「归档」同类可达
  await c.eval(`(() => { const btns = [...document.querySelectorAll('[aria-label="分册"] button')]; btns.find(b => b.textContent.includes('散页')).click(); })()`);
  await c.waitFor(`location.search.includes('view=loose')`, { timeout: 15000 });
  ok("「散页」签可达", await c.eval(`new URLSearchParams(location.search).get('view') === 'loose'`));
  await c.eval(`(() => { const btns = [...document.querySelectorAll('[aria-label="分册"] button')]; btns.find(b => b.textContent.includes('归档')).click(); })()`);
  await c.waitFor(`location.search.includes('view=archive')`, { timeout: 15000 });
  ok("「归档」签可达", await c.eval(`new URLSearchParams(location.search).get('view') === 'archive'`));

  /* ---------- 汇总 ---------- */
  const fails = results.filter((r) => !r.pass);
  console.log(`\n${results.length - fails.length}/${results.length} 项通过;控制台 error ${errors.length} 条`);
  if (errors.length) console.log(errors.join("\n"));
  process.exitCode = fails.length || errors.length ? 1 : 0;
} finally {
  await c.close();
}
