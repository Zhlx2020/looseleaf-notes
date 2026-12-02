// Phase 9b 验收:真实鼠标路径 + 375×812 触屏模拟(CDP 真实坐标输入,不是 element.click())。
// 用法: node scripts/verify-phase9b.mjs [b1|all]   (需 dev server 在 3006)
// 会临时建一张「测试-p9b-」前缀的笔记走完置顶/移分册/删除,结束时删掉。
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P9B_BASE ?? "http://localhost:3006";
const OUT = "docs/phase9b/shots";
const CDP_PORT = 9471; // 不用 cdp.mjs 默认的 9333:三个 worktree 并行,共用端口会连到别人的 Chrome
const STAGE = process.argv[2] ?? "all";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

// 第一行即标题:故意写长,验证标题换行时不会压到右侧常驻的图钉/⋯
// (断言里按前缀「测试-p9b-触屏可达」找卡)
const LONG_TITLE =
  "测试-p9b-触屏可达:这是一个足够长的标题,用来验证标题换行时不会压到右侧常驻的图钉与更多操作按钮";

async function bff(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  return { status: res.status, body: await res.json().catch(() => null) };
}

const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/* ---------- 设备形态 ---------- */

async function phone(c) {
  await c.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await c.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "hover", value: "none" },
      { name: "pointer", value: "coarse" },
      { name: "prefers-color-scheme", value: "light" },
    ],
  });
}

async function desktop(c, width = 1440, height = 1000) {
  await c.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
}

/** 真实触控点按。 */
async function tap(c, x, y) {
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await sleep(40);
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(250);
}

async function key(c, k) {
  await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k });
  await sleep(250);
}

/* ---------- 页面内查询(在浏览器里跑的片段) ---------- */

const FIND_CARD = `[...document.querySelectorAll("article")].find((a) => a.textContent.includes(${JSON.stringify("测试-p9b-触屏可达")}))`;
const R = `(el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; }`;
const RECTS_OVERLAP = `(a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)`;

/** 把某张卡滚进视口,返回它的图钉/⋯ 的位置与常驻透明度。 */
async function cardActions(c) {
  return c.eval(`(() => {
    const card = ${FIND_CARD};
    if (!card) return null;
    card.scrollIntoView({ block: "center" });
    const pin = card.querySelector('button[aria-label="置顶"], button[aria-label="取消置顶"]');
    const more = card.querySelector('button[aria-label="更多操作"]');
    if (!pin || !more) return { card: true, pin: null, more: null };
    const root = more.parentElement;
    const range = document.createRange();
    const title = card.querySelector("h2 a");
    range.selectNodeContents(title);
    const trs = [...range.getClientRects()];
    const pr = pin.getBoundingClientRect();
    const mr = more.getBoundingClientRect();
    const hit = (r) => trs.some((t) => (${RECTS_OVERLAP})(r, t));
    return {
      card: true,
      opacity: getComputedStyle(root).opacity,
      pin: (${R})(pin), more: (${R})(more),
      pinOverTitle: hit(pr), moreOverTitle: hit(mr),
      pinIsSvg: !!pin.querySelector("svg"),
      moreIsIcon: !!more.querySelector('svg[data-slot="icon"]'),
      pinned: card.textContent.includes("置顶") && pin.getAttribute("aria-label") === "取消置顶",
    };
  })()`);
}

async function waitFor(expr, { timeout = 8000, label = expr } = {}) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    last = await expr();
    if (last) return last;
    await sleep(200);
  }
  throw new Error(`等待超时: ${label}`);
}

/** portal 菜单:是否存在、菜单项、每项是否可被真实点中(elementFromPoint 落在菜单内)且在视口内。 */
async function menuState(c) {
  return c.eval(`(() => {
    const menu = document.querySelector('body > [role="menu"][aria-label="笔记操作"]');
    if (!menu) return null;
    const items = [...menu.querySelectorAll('[role="menuitem"]')].map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        label: el.textContent.trim(),
        inMenu: !!hit && menu.contains(hit),
        inViewport: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
        cx: r.x + r.width / 2, cy: r.y + r.height / 2,
      };
    });
    const mr = menu.getBoundingClientRect();
    return { items, menuInViewport: mr.left >= 0 && mr.right <= window.innerWidth && mr.top >= 0 && mr.bottom <= window.innerHeight, rect: { left: mr.left, right: mr.right, top: mr.top, bottom: mr.bottom } };
  })()`);
}

async function tapMenuItem(c, label) {
  const item = await waitFor(async () => {
    const m = await menuState(c);
    return m?.items.find((i) => i.label === label) ?? null;
  }, { label: `菜单项「${label}」` });
  await tap(c, item.cx, item.cy);
}

/**
 * 删除确认框:尺寸、默认焦点、按钮可点性、遮罩是否真的盖住后面的卡片
 * (确认框原来内联渲染在卡片这个 stacking context 里,后面的卡片会画在它上面)。
 * probe.cardIndex:探第 N 张卡片(article)上的两个点是否被遮罩盖住。
 */
async function dialogState(c, probe = {}) {
  return c.eval(`(() => {
    const d = document.querySelector('[role="dialog"][aria-label="删除笔记"]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const inside = (x, y) => { const el = document.elementFromPoint(x, y); return !!el && d.contains(el); };
    const btns = [...d.querySelectorAll("button")].map((b) => {
      const br = b.getBoundingClientRect();
      const el = document.elementFromPoint(br.x + br.width / 2, br.y + br.height / 2);
      return { label: b.textContent.trim(), hit: el === b || b.contains(el), cx: br.x + br.width / 2, cy: br.y + br.height / 2 };
    });
    let cardPts = [];
    if (${JSON.stringify(probe.cardIndex ?? null)} !== null) {
      const card = document.querySelectorAll("article")[${JSON.stringify(probe.cardIndex ?? -1)}];
      if (card) {
        const cr = card.getBoundingClientRect();
        // 探点必须严格落在视口内:卡片下方那一点在触屏上可能滚出视口,拿它当「没盖住」是探针自己的错
        // (elementFromPoint 在 y === innerHeight 的边界值上返回 null,所以用严格小于)
        const y1 = Math.min(cr.bottom - 12, cr.top + 24);
        const y2 = cr.y + cr.height / 2;
        cardPts = [[cr.x + cr.width / 2, y1], [cr.x + 60, y2]].filter(([, y]) => y >= 0 && y < window.innerHeight - 1);
      }
    }
    const pts = [...cardPts, ...${JSON.stringify(probe.points ?? [])}];
    return {
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      vw: window.innerWidth, vh: window.innerHeight,
      focus: document.activeElement?.textContent?.trim(),
      btns,
      cover: pts.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), onScreen: x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight, covered: inside(x, y) })),
    };
  })()`);
}

/** 真实鼠标走一遍:某张卡的 ⋯ → 删除,返回确认框状态(不真删)。 */
async function openDeleteDialogFrom(c, cardIndex, pick, probe) {
  const more = await c.eval(`(() => {
    const cards = [...document.querySelectorAll("article")].filter((a) => a.querySelector('button[aria-label="更多操作"]'));
    const card = cards[${JSON.stringify(cardIndex)}];
    if (!card) return null;
    card.scrollIntoView({ block: "start" });
    const b = card.querySelector('button[aria-label="更多操作"]');
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!more) throw new Error(`找不到第 ${cardIndex} 张卡`);
  await sleep(300);
  await pick(c, more);
  await tapMenuItem(c, "删除");
  await waitFor(() => dialogState(c), { label: "删除确认框" });
  await sleep(400); // 等卡片 hover 位移的过渡结束再量
  return dialogState(c, probe);
}

/* ============================== 开始 ============================== */

// 建临时测试笔记(结束时删)
let noteId = null;
if (STAGE === "all" || STAGE === "b1") {
  const created = await bff("/api/memos", json("POST", { content: `${LONG_TITLE}\n\n第二行,给摘要用。` }));
  noteId = created.body?.note?.id ?? null;
  ok("建临时测试笔记", created.status === 201 && !!noteId, `id=${noteId}`);
}

const c = await launch({ width: 1440, height: 1000, port: CDP_PORT });
const consoleIssues = [];
c.on("Runtime.exceptionThrown", (p) => consoleIssues.push("EXC " + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text)));
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    consoleIssues.push(`[${p.type}] ` + (p.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
  }
});

try {
  /* =================== B1-A 桌面(鼠标路径) =================== */
  await desktop(c);
  await c.goto(`${BASE}/`, { waitMs: 4000 });

  const rest = await waitFor(() => cardActions(c), { label: "测试卡片" });
  await sleep(300);
  ok("桌面:图钉/⋯ 常驻(静止 opacity 0.45,不是 0)", rest.opacity === "0.45", `opacity=${rest.opacity}`);
  ok("桌面:图钉触控目标 ≥44×44", rest.pin?.w >= 44 && rest.pin?.h >= 44, `${rest.pin?.w}×${rest.pin?.h}`);
  ok("桌面:⋯ 触控目标 ≥44×44", rest.more?.w >= 44 && rest.more?.h >= 44, `${rest.more?.w}×${rest.more?.h}`);
  ok("桌面:长标题换行也不压到图钉/⋯", !rest.pinOverTitle && !rest.moreOverTitle, `pin=${rest.pinOverTitle} more=${rest.moreOverTitle}`);
  ok("桌面:图钉是手绘 SVG、⋯ 是手绘 Icon", rest.pinIsSvg && rest.moreIsIcon);

  // 全部卡片:动作不压标题
  const allOverlaps = await c.eval(`(() => {
    const out = [];
    for (const card of document.querySelectorAll("article")) {
      const title = card.querySelector("h2 a");
      if (!title) continue;
      const range = document.createRange(); range.selectNodeContents(title);
      const trs = [...range.getClientRects()];
      for (const b of card.querySelectorAll('button[aria-label="更多操作"], button[aria-label="置顶"], button[aria-label="取消置顶"]')) {
        if (trs.some((t) => (${RECTS_OVERLAP})(b.getBoundingClientRect(), t))) out.push(title.textContent.slice(0, 10) + ":" + b.getAttribute("aria-label"));
      }
    }
    return out;
  })()`);
  ok("桌面:全部卡片的管理动作都不压标题", allOverlaps.length === 0, JSON.stringify(allOverlaps));

  // 真实鼠标移到卡上 → 提满
  const bodyPt = await c.eval(`(() => { const card = ${FIND_CARD}; card.scrollIntoView({ block: "center" }); const p = card.querySelector("h2 a"); const r = p.getBoundingClientRect(); return { x: r.x + 12, y: r.bottom + 24 }; })()`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: bodyPt.x, y: bodyPt.y, button: "none" });
  await sleep(400);
  const hovered = await c.eval(`getComputedStyle((${FIND_CARD}).querySelector('button[aria-label="更多操作"]').parentElement).opacity`);
  ok("桌面:卡片 hover 提满到 1", hovered === "1", `opacity=${hovered}`);

  // 真实鼠标点 ⋯ → 菜单
  await c.clickAt(rest.more.cx, rest.more.cy);
  const menu = await waitFor(() => menuState(c), { label: "笔记菜单" });
  const labels = menu.items.map((i) => i.label);
  ok("桌面:真实鼠标点 ⋯ 打开菜单", menu.items.length > 0, JSON.stringify(labels));
  ok("桌面:菜单含 置顶/移至分册/归档/删除", ["置顶", "移至分册", "归档", "删除"].every((l) => labels.includes(l)));
  ok("桌面:每个菜单项都可点中且在视口内", menu.items.every((i) => i.inMenu && i.inViewport) && menu.menuInViewport, JSON.stringify(menu.rect));
  await c.screenshot(`${OUT}/b1-desktop-menu-open.png`);

  // 点「删除」→ 严肃确认框,默认聚焦「取消」;Esc 关掉,不真删
  const del = menu.items.find((i) => i.label === "删除");
  await c.clickAt(del.cx, del.cy);
  const dialog = await waitFor(() => dialogState(c), { label: "删除确认框" });
  ok("桌面:点删除弹出确认框,默认聚焦「取消」", dialog.focus === "取消", `focus=${dialog.focus}`);
  await sleep(400); // 卡片 hover 位移有 120ms 过渡,等它结束
  const dialogFull = await dialogState(c, { cardIndex: 2, points: [[1400, 950], [60, 950], [1400, 60]] });
  ok("桌面:确认框铺满视口(fixed 没被卡片吃掉)", dialogFull.rect.w >= 1440 && dialogFull.rect.h >= 1000, JSON.stringify(dialogFull.rect));
  ok("桌面:确认框盖住四角与后面的卡片", dialogFull.cover.every((p) => p.covered), JSON.stringify(dialogFull.cover.map((p) => p.covered)));
  await c.screenshot(`${OUT}/b1-desktop-delete-confirm.png`);
  await key(c, "Escape");
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4, button: "none" });
  await sleep(300);

  // 列表中段的卡片:确认框必须盖住排在它后面的卡片(原来后面的卡片会画在确认框上面)
  // (article 下标含「写一张」:测试卡在 1,这里从第 2 张笔记卡触发,探它后面那张)
  const mid = await openDeleteDialogFrom(c, 3, async (cc, pt) => cc.clickAt(pt.x, pt.y), { cardIndex: 5, points: [[1400, 950], [60, 950]] });
  const onScreen = mid.cover.filter((p) => p.onScreen);
  ok("桌面:列表中段卡片的确认框铺满视口", mid.rect.w >= 1440 && mid.rect.h >= 1000, JSON.stringify(mid.rect));
  ok("桌面:确认框盖住排在后面的卡片和四角(命中的都是遮罩)", onScreen.length >= 3 && onScreen.every((p) => p.covered), JSON.stringify(mid.cover));
  ok("桌面:确认框的「取消」「删除」都可点中", mid.btns.length === 2 && mid.btns.every((b) => b.hit), JSON.stringify(mid.btns.map((b) => `${b.label}:${b.hit}`)));
  await c.screenshot(`${OUT}/b1-desktop-delete-confirm-midlist.png`);
  await key(c, "Escape");
  await sleep(300);

  // focus-within 提满(键盘可达)
  await c.eval(`(${FIND_CARD}).scrollIntoView({ block: "center" })`);
  await c.eval(`(${FIND_CARD}).querySelector('button[aria-label="置顶"], button[aria-label="取消置顶"]').focus()`);
  await sleep(400); // opacity 有 120ms 过渡
  const focused = await c.eval(`getComputedStyle((${FIND_CARD}).querySelector('button[aria-label="更多操作"]').parentElement).opacity`);
  ok("桌面:focus-within 提满到 1", focused === "1", `opacity=${focused}`);
  await c.eval(`document.activeElement.blur()`);

  /* =================== B1-B 375×812 触屏模拟 =================== */
  await phone(c);
  await c.goto(`${BASE}/`, { waitMs: 4000 });
  const t = await waitFor(() => cardActions(c), { label: "触屏:测试卡片" });
  await sleep(300);
  ok("触屏:图钉/⋯ 常驻可见(opacity 0.45)", t.opacity === "0.45", `opacity=${t.opacity}`);
  ok("触屏:图钉触控目标 ≥44×44", t.pin?.w >= 44 && t.pin?.h >= 44, `${t.pin?.w}×${t.pin?.h}`);
  ok("触屏:⋯ 触控目标 ≥44×44", t.more?.w >= 44 && t.more?.h >= 44, `${t.more?.w}×${t.more?.h}`);
  ok("触屏:动作不压标题", !t.pinOverTitle && !t.moreOverTitle, `pin=${t.pinOverTitle} more=${t.moreOverTitle}`);
  ok("触屏:动作在卡片内、视口内", [t.pin, t.more].every((r) => r.x >= 0 && r.x + r.w <= 375 && r.y >= 0 && r.y + r.h <= 812));
  const noHscroll = await c.eval(`document.documentElement.scrollWidth <= window.innerWidth`);
  ok("触屏:页面无横向溢出", noHscroll === true);
  await c.screenshot(`${OUT}/b1-touch-375-actions.png`);

  // 真实触控:点 ⋯ → 菜单
  await tap(c, t.more.cx, t.more.cy);
  const tmenu = await waitFor(() => menuState(c), { label: "触屏:笔记菜单" });
  ok("触屏:真实点按 ⋯ 打开菜单", tmenu.items.length > 0, JSON.stringify(tmenu.items.map((i) => i.label)));
  ok("触屏:菜单整体在 375 视口内,每项可点中", tmenu.menuInViewport && tmenu.items.every((i) => i.inMenu && i.inViewport), JSON.stringify(tmenu.rect));
  await c.screenshot(`${OUT}/b1-touch-375-menu-open.png`);

  // 置顶 → 取消置顶
  await tapMenuItem(c, "置顶");
  await waitFor(async () => (await cardActions(c))?.pinned === true, { label: "置顶生效" });
  ok("触屏:点「置顶」生效(卡片出现取消置顶态)", true);
  await tap(c, (await cardActions(c)).more.cx, (await cardActions(c)).more.cy);
  await tapMenuItem(c, "取消置顶");
  await waitFor(async () => (await cardActions(c))?.pinned === false, { label: "取消置顶生效" });
  ok("触屏:点「取消置顶」生效", true);

  // 移至分册 → 移回散页
  const spaceBefore = (await bff(`/api/memos/${noteId}`)).body?.note?.space ?? null;
  await tap(c, (await cardActions(c)).more.cx, (await cardActions(c)).more.cy);
  await tapMenuItem(c, "移至分册");
  await tapMenuItem(c, "手绘笔记");
  const moved = await waitFor(async () => ((await bff(`/api/memos/${noteId}`)).body?.note?.space ?? "").startsWith("spaces/"), { label: "移至分册生效" });
  ok("触屏:⋯ → 移至分册 生效", !!moved, `space=${moved}`);
  await c.eval(`(${FIND_CARD}).scrollIntoView({ block: "center" })`);
  await sleep(300);
  await tap(c, (await cardActions(c)).more.cx, (await cardActions(c)).more.cy);
  await tapMenuItem(c, "移至分册");
  await tapMenuItem(c, "移到散页");
  await waitFor(async () => { const s = (await bff(`/api/memos/${noteId}`)).body?.note?.space; return s === "" || s == null; }, { label: "移回散页" });
  ok("触屏:⋯ → 移到散页 生效(复原)", true, `before=${JSON.stringify(spaceBefore)}`);

  // 侧栏分册签的 ⋯(重命名/删除分册)在触屏上可达,且下拉不被下面的签盖住
  const tab = await c.eval(`(() => {
    const btn = document.querySelector('nav[aria-label="分册"] button[aria-label="管理分册 手绘笔记"]');
    if (!btn) return null;
    btn.scrollIntoView({ block: "center" });
    const r = btn.getBoundingClientRect();
    return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height, opacity: getComputedStyle(btn).opacity };
  })()`);
  ok("触屏:分册签 ⋯ 常驻且 ≥44×44", !!tab && tab.opacity === "0.45" && tab.w >= 44 && tab.h >= 44, JSON.stringify(tab));
  await tap(c, tab.cx, tab.cy);
  const tabMenu = await waitFor(() => c.eval(`(() => {
    const menu = document.querySelector('nav[aria-label="分册"] [role="menu"]');
    if (!menu) return null;
    return [...menu.querySelectorAll('[role="menuitem"]')].map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { label: el.textContent.trim(), inMenu: !!hit && menu.contains(hit), cx: r.x + r.width / 2, cy: r.y + r.height / 2 };
    });
  })()`), { label: "分册签菜单" });
  ok("触屏:分册签下拉的「重命名」「删除分册」都没被下面的签盖住", tabMenu.every((i) => i.inMenu), JSON.stringify(tabMenu.map((i) => `${i.label}:${i.inMenu}`)));
  await c.screenshot(`${OUT}/b1-touch-375-tab-menu.png`);
  const rename = tabMenu.find((i) => i.label === "重命名");
  await tap(c, rename.cx, rename.cy);
  const renameDlg = await waitFor(() => c.eval(`!!document.querySelector('[role="dialog"][aria-label="重命名分册"]')`), { label: "重命名对话框" });
  ok("触屏:点「重命名」打开重命名对话框(没误触到下面的签)", renameDlg === true);
  await key(c, "Escape");

  // 删除:⋯ → 删除 → 确认框 → 真删
  await c.eval(`(${FIND_CARD}).scrollIntoView({ block: "center" })`);
  await sleep(300);
  await tap(c, (await cardActions(c)).more.cx, (await cardActions(c)).more.cy);
  await tapMenuItem(c, "删除");
  const delDlg = await waitFor(() => dialogState(c, { cardIndex: 2, points: [[8, 800], [367, 8]] }), { label: "触屏:删除确认框" });
  await sleep(400);
  ok("触屏:点「删除」弹出确认框,默认聚焦「取消」", delDlg.focus === "取消", `focus=${delDlg.focus}`);
  ok("触屏:确认框铺满 375×812,盖住后面的卡片", delDlg.rect.w >= 375 && delDlg.rect.h >= 812 && delDlg.cover.filter((p) => p.onScreen).every((p) => p.covered) && delDlg.cover.some((p) => p.onScreen && p.covered), `${JSON.stringify(delDlg.rect)} ${JSON.stringify(delDlg.cover.map((p) => p.covered))}`);
  ok("触屏:确认框的「取消」「删除」都可点中", delDlg.btns.length === 2 && delDlg.btns.every((b) => b.hit), JSON.stringify(delDlg.btns.map((b) => `${b.label}:${b.hit}`)));
  await c.screenshot(`${OUT}/b1-touch-375-delete-confirm.png`);
  const delBtn = delDlg.btns.find((b) => b.label === "删除");
  await tap(c, delBtn.cx, delBtn.cy);
  await waitFor(async () => (await cardActions(c)) === null, { label: "卡片消失" });
  const toast = await c.eval(`!!document.querySelector('[role="status"]')`);
  ok("触屏:确认后笔记被删除,出现撤销 toast", toast === true);
  noteId = null;
} finally {
  await c.close();
}

// 清理(任何一步失败都不留测试数据)
if (noteId) {
  await bff(`/api/memos/${noteId}`, { method: "DELETE" });
  console.log(`(清理测试笔记 ${noteId})`);
}

ok("控制台 0 error/warning、0 未捕获异常(含 hydration)", consoleIssues.length === 0, consoleIssues.slice(0, 5).join(" | ").slice(0, 600));

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
