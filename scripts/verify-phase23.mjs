// Phase 23 端到端验收:空分册「写下第一张」带分册上下文,保存后落进该分册。
//
// 真实路径:
//   1) 建一个空分册
//   2) 修复前实例(master, :3000)打开该分册 → 空态「写下第一张」href 不含 space(复现 bug)
//   3) 修复后实例(:3028)打开该分册 → 空态 href 含 space(修复断言)
//   4) 真实点击「写下第一张」→ 写内容 → 保存 → 回跳该分册 → 新笔记出现在列表
//   5) API 断言:新笔记 space === spaces/<id> 且 visibility === SPACE,且没掉进散页
//
// 会话:本地 dev 的 ll_session 是无签名的 base64url JSON,这里用长期 PAT 直接铸一个,
// 等价于「已登录用户」,让写操作记在当前用户名下。PAT 只从 .env.local 读,不打印。
import { readFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P23_BASE ?? "http://localhost:3028";
const BEFORE_BASE = process.env.P23_BEFORE ?? "http://localhost:3000";
const MEMOS = process.env.P23_MEMOS ?? "http://localhost:8081";
const OUT = "docs/phase23/shots";

const PAT = readFileSync(".env.local", "utf8").match(/memos_pat_[A-Za-z0-9]+/)?.[0];
if (!PAT) throw new Error("找不到 PAT(.env.local)");

const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const memosApi = async (path, init = {}) => {
  const res = await fetch(MEMOS + path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${PAT}`, ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => null);
  return { res, data };
};
const bffApi = async (path, init = {}) => {
  const res = await fetch(BASE + path, init);
  const data = await res.json().catch(() => null);
  return { res, data };
};

const setTextarea = (value) => `(() => {
  const ta = document.querySelector('textarea');
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, ${JSON.stringify(value)});
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`;

const stamp = Date.now().toString(36).slice(-5);
const MARKER = `p23落册验收 ${stamp}`;
let spaceId = null;
let noteId = null;

const c = await launch({ width: 1440, height: 1100, port: 9423 });
const errors = [];
c.on("Runtime.exceptionThrown", (p) =>
  errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});

// 交付截图去掉 Next dev 的 "N Issue" 浮标(既有 dev 预渲染告警,见文末)。
const shot = async (path) => {
  await c.eval(`document.querySelectorAll('nextjs-portal').forEach((e) => e.remove())`).catch(() => {});
  await c.screenshot(path);
};

try {
  /* ---------- 建空分册 ---------- */
  const created = await bffApi("/api/spaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: `p23空册${stamp}` }),
  });
  if (!created.res.ok) throw new Error(`建分册失败 ${created.res.status} ${JSON.stringify(created.data)}`);
  const space = created.data.space;
  spaceId = space.name.replace(/^spaces\//, "");
  const SPACE_PARAM = `spaces/${spaceId}`;
  ok("空分册已创建", !!spaceId, space.title);

  /* ---------- 修复前(:3000 master)复现 ---------- */
  let beforeHref = null;
  try {
    await c.goto(`${BEFORE_BASE}/?view=${spaceId}`, { waitMs: 2500 });
    await c.waitFor(`document.body.textContent.includes('还是空的')`, { timeout: 25000 });
    beforeHref = await c.eval(`document.querySelector('a[href^="/note/new"]')?.getAttribute('href') ?? null`);
    await shot(`${OUT}/01-before-empty-book.png`);
    ok(
      "修复前:空态链接不带分册上下文(bug 复现)",
      beforeHref === "/note/new?sample=1",
      beforeHref,
    );
  } catch (e) {
    ok("修复前实例可达(:3000)", false, e.message);
  }

  /* ---------- 登录态(用 PAT 铸 ll_session) ---------- */
  const me = await memosApi("/api/auth/me");
  if (!me.res.ok) throw new Error(`/api/auth/me 失败 ${me.res.status}`);
  const u = me.data.user;
  const session = {
    token: PAT,
    user: {
      name: u.name,
      username: u.username,
      displayName: u.displayName || u.username,
      avatarUrl: u.avatarUrl ?? "",
      role: u.role ?? "USER",
    },
    expiresAt: Date.now() + 60 * 60 * 1000,
  };
  await c.send("Network.enable");
  await c.send("Network.setCookie", {
    name: "ll_session",
    value: Buffer.from(JSON.stringify(session), "utf8").toString("base64url"),
    url: BASE,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  });

  /* ---------- 修复后:空态 href ---------- */
  await c.goto(`${BASE}/?view=${spaceId}`, { waitMs: 2500 });
  await c.waitFor(`document.body.textContent.includes('还是空的')`, { timeout: 25000 });
  const emptyState = await c.eval(`(() => {
    const a = document.querySelector('a[href^="/note/new"]');
    return {
      href: a?.getAttribute('href') ?? null,
      heading: document.querySelector('h2')?.textContent?.trim() ?? '',
      button: a?.textContent?.trim() ?? '',
      hasSampleLink: !!document.querySelector('a[href="/note/sample"]'),
    };
  })()`);
  await shot(`${OUT}/02-after-empty-book.png`);
  ok(
    "修复后:空态「写下第一张」带分册上下文",
    emptyState.href === `/note/new?sample=1&space=${encodeURIComponent(SPACE_PARAM)}`,
    emptyState.href,
  );
  ok("空态文案指明是哪个分册", emptyState.heading.includes(space.title), `${emptyState.heading} / ${emptyState.button}`);

  /* ---------- 真实点击 → 写 → 保存 ---------- */
  await c.click('a[href^="/note/new"]');
  await c.waitFor(`location.pathname === '/note/new'`, { timeout: 20000 });
  await sleep(1200); // 等编辑器 hydrate + sample 预填
  const editorSearch = await c.eval(`location.search`);
  ok(
    "编辑器收到分册上下文",
    editorSearch.includes(`space=${encodeURIComponent(SPACE_PARAM)}`),
    editorSearch,
  );

  const filled = await c.eval(setTextarea(`# ${MARKER}\n\n这一张是从空分册的「写下第一张」写下的。\n`));
  ok("编辑器可写入", filled);
  await sleep(1200); // 自动保存 400ms 防抖
  const saveState = await c.eval(`(() => {
    const btn = document.querySelector('#editor-save');
    return { exists: !!btn, label: btn?.textContent?.trim() ?? '' };
  })()`);
  ok("保存按钮就位", saveState.exists, saveState.label);
  await c.click("#editor-save");

  await c.waitFor(
    `location.pathname === '/' && location.search.includes('view=${spaceId}')`,
    { timeout: 20000 },
  );
  await sleep(2600); // 等路由切换与流式补数据彻底稳定,避免截到过渡残影
  const after = await c.eval(`(() => ({
    url: location.pathname + location.search,
    heading: document.querySelector('h2')?.textContent?.trim() ?? '',
    hasMarker: (document.body.textContent ?? '').includes(${JSON.stringify(MARKER)}),
    cardCount: document.querySelectorAll('article').length,
  }))()`);
  await shot(`${OUT}/03-after-saved-in-book.png`);
  ok("保存后回跳到该分册视图", after.url.includes(`view=${spaceId}`), after.url);
  ok("新笔记出现在该分册列表(真实渲染)", after.hasMarker && after.cardCount >= 1, JSON.stringify(after));

  /* ---------- API 断言 ---------- */
  const listing = await bffApi(`/api/memos?view=${spaceId}&pageSize=20`);
  const saved = (listing.data?.notes ?? []).find((n) => n.content.includes(MARKER));
  if (saved) noteId = saved.id;
  ok(
    "API:新笔记 space 字段正确(SPACE)",
    saved?.space === SPACE_PARAM && saved?.visibility === "SPACE",
    JSON.stringify({ space: saved?.space, visibility: saved?.visibility, id: saved?.id }),
  );

  const loose = await bffApi(`/api/memos?view=loose&pageSize=50`);
  ok("没有误落散页", !(loose.data?.notes ?? []).some((n) => n.content.includes(MARKER)));

  // 已知既有问题(非 p23 引入):登录态访问 /note/new 时,getSession 的
  // `expiresAt <= Date.now()` 在 dev 预渲染阶段被 Next 判为 unstable value。
  // master(:3000)同一份 src/lib/auth/session.ts,复现一致,故不作为本次失败项。
  const knownPreexisting = (e) => /unstable value `Date\.now\(\)` while prerendering/.test(e);
  const realErrors = errors.filter((e) => !knownPreexisting(e));
  ok(
    "浏览器无未捕获异常(排除既有 dev 预渲染告警)",
    realErrors.length === 0,
    realErrors.slice(0, 3).join(" | ") || `已知既有告警 ${errors.length - realErrors.length} 条`,
  );
} catch (e) {
  ok("脚本执行完成", false, e.message);
} finally {
  if (noteId) await memosApi(`/api/memos/${noteId}`, { method: "DELETE" }).catch(() => {});
  if (spaceId) {
    // 兜底:按标题找漏网的测试笔记
    const all = await memosApi(`/api/memos?pageSize=200`).catch(() => ({ data: null }));
    const stray = (all.data?.memos ?? []).filter((m) => String(m.content ?? "").includes(MARKER));
    for (const m of stray) {
      const id = String(m.name ?? "").replace(/^memos\//, "");
      await memosApi(`/api/memos/${id}`, { method: "DELETE" }).catch(() => {});
    }
    await bffApi(`/api/spaces/${spaceId}`, { method: "DELETE" }).catch(() => {});
  }
  await c.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exit(1);
