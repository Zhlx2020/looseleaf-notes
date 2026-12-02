// 扩充版 7 步真实用户流程终验 v2(认证态)
// p17 后写操作需要登录;脚本自建「终验」测试账号,收尾自清理。
import { launch, sleep } from "./cdp.mjs";

const BASE = "http://localhost:3000";
const MEMOS = "http://localhost:8081";
const SHOTS = "C:/Users/zlx/Documents/AIwork/qoder/shots/user-flow";
const results = [];
const ok = (step, name, pass, note = "") => {
  results.push({ step, name, pass, note });
  console.log(`${pass ? "✅" : "❌"} ⑦${step} ${name} ${note}`);
};

const PAT = (await import("node:fs")).readFileSync(".env.local", "utf-8").match(/memos_pat_[A-Za-z0-9]*/)?.[0];
if (!PAT) throw new Error("找不到 PAT");

async function memosApi(path, opts = {}) {
  const res = await fetch(MEMOS + path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${PAT}`, ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { ok: res.ok, status: res.status, data };
}

let SESSION_COOKIE = null;
async function bffApi(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(SESSION_COOKIE ? { Cookie: SESSION_COOKIE } : {}), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 300) }; }
  return { ok: res.ok, status: res.status, data, setCookie: res.headers.get("set-cookie") };
}
function deriveTitle(content) {
  for (const line of String(content || "").split("\n")) {
    const t = line.trim().replace(/^#{1,6}\s+/, "").replace(/<[^>]+>/g, "").trim();
    if (t) return t;
  }
  return "无标题";
}

const c = await launch({ width: 1440, height: 1000 });
let createdNoteIds = [];
try {
  // ---------- 0. 建测试账号 + Node 登录 ----------
  const stamp = Date.now().toString(36).slice(-5);
  const TEST_USER = `zenyan${stamp}`;
  const TEST_PASS = "Zenyan-" + stamp + "-pw";
  const cu = await memosApi("/api/users", { method: "POST", body: JSON.stringify({ username: TEST_USER, password: TEST_PASS, displayName: "终验用户" }) });
  if (!cu.ok) throw new Error("建测试用户失败: " + JSON.stringify(cu.data).slice(0, 150));
  console.log(`测试账号 ${TEST_USER} 已创建`);

  const si = await bffApi("/api/auth/signin", { method: "POST", body: JSON.stringify({ username: TEST_USER, password: TEST_PASS }) });
  if (!si.ok) throw new Error("登录失败: " + JSON.stringify(si.data).slice(0, 150));
  const rawCookie = si.setCookie || "";
  SESSION_COOKIE = rawCookie.split(/,(?=[^;]+?=)/).map((s) => s.split(";")[0]).join("; ");
  console.log("BFF session cookie 已获取:", SESSION_COOKIE.slice(0, 30) + "...");

  // ---------- ① 打开首页(游客态可见=游客预览) ----------
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  const home = await c.eval(`(() => ({ cards: document.querySelectorAll("article").length, sidebar: !!document.querySelector("aside, nav"), search: !!document.querySelector('input[placeholder*="搜索"]') }))()`);
  ok(1, "首页呈现(游客可读)", home.cards > 0 && home.sidebar && home.search, `cards=${home.cards}`);

  // ---------- 0b. CDP 走登录表单,浏览器进入认证态 ----------
  await c.goto(`${BASE}/signin`, { waitMs: 2000 });
  const creds = { user: TEST_USER, pass: TEST_PASS };
  await c.eval(`
    (() => {
      const u = document.querySelector('input[name="username"], input[type="text"]');
      const p = document.querySelector('input[name="password"], input[type="password"]');
      if (!u || !p) throw new Error("登录表单字段缺失");
      const su = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      su.call(u, ${JSON.stringify(creds.user)}); u.dispatchEvent(new Event("input", { bubbles: true }));
      su.call(p, ${JSON.stringify(creds.pass)}); p.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()
  `);
  const loginBtn = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find((b) => /登录|登入|sign in/i.test(b.textContent));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  if (!loginBtn) throw new Error("找不到登录按钮");
  await c.clickAt(loginBtn.x, loginBtn.y);
  await sleep(2500);
  const authed = await c.eval(`fetch("/api/auth/session").then(r => r.json()).then(d => !!d.user || !!d.username || JSON.stringify(d).includes("${creds.user}"))`);
  ok(0, "登录会话(CDP 表单)", !!authed);

  // ---------- ② 写一张(带批注)→ 保存 → 刷新不丢 ----------
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  const writeRect = await c.eval(`
    (() => {
      const el = [...document.querySelectorAll("a,button")].find((x) => x.textContent.includes("写一张"));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  await c.clickAt(writeRect.x, writeRect.y);
  await sleep(2000);
  const CONTENT = "# 终验-流程笔记\n\n这一段要高亮我的文字。\n\n| 列A | 列B |\n|---|---|\n| 1 | 2 |\n";
  const taReady = await c.eval(`
    (() => {
      const t = document.querySelector("textarea");
      if (!t) throw new Error("无 textarea");
      t.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
      setter.call(t, ${JSON.stringify(CONTENT)});
      t.dispatchEvent(new Event("input", { bubbles: true }));
      const i = ${JSON.stringify(CONTENT)}.indexOf("高亮我");
      t.setSelectionRange(i, i + 3);
      return true;
    })()
  `);
  await sleep(300);
  const hlRect = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "高亮");
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  if (hlRect) { await c.clickAt(hlRect.x, hlRect.y); await sleep(300); }
  const saveRect = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("保存"));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  if (saveRect) await c.clickAt(saveRect.x, saveRect.y);
  await sleep(1800);
  // API 找到这篇(登录态 BFF)
  let mine = null;
  for (let p = 1; p <= 6; p++) {
    const { data } = await bffApi(`/api/memos?page=${p}`);
    for (const n of data.notes || []) if (deriveTitle(n.content).startsWith("终验-")) mine = n;
    if (!data.hasNext) break;
  }
  ok(2, "写入+批注+保存", !!mine && /data-annot/.test(mine.content), mine ? "annot=" + (/data-annot="(\w+)"/.exec(mine.content)?.[1] ?? "?") : "未找到");
  if (!mine) throw new Error("步骤 ② 失败");
  createdNoteIds.push(mine.id);
  await c.goto(`${BASE}/note/${mine.id}`, { waitMs: 2500 });
  const persisted = await c.eval(`document.body.textContent.includes("高亮我") || document.body.textContent.includes("这一段要")`);
  ok(2, "刷新后持久", !!persisted);

  // ---------- ③ 阅读态无画一笔(p29) + 编辑器画一笔→正文引用 ----------
  const detailCanvasBtn = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find((b) => /画一笔|画板/.test(b.textContent) || /画/.test(b.getAttribute("aria-label") || ""));
      return btn ? b_label(btn) : null;
      function b_label(x) { return x.getAttribute("aria-label") || x.textContent.trim(); }
    })()
  `).catch(() => null);
  ok(3, "阅读态无画一笔入口", !detailCanvasBtn, detailCanvasBtn || "");
  // 进编辑器,工具栏画一笔
  let canvasOk = false, hasCanvasRef = false;
  const menuB = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll('button[aria-label="更多操作"]')][0];
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  if (menuB) {
    await c.clickAt(menuB.x, menuB.y);
    await sleep(400);
    const editItem = await c.eval(`
      (() => {
        const el = [...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent.trim() === "编辑");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()
    `);
    if (editItem) {
      await c.clickAt(editItem.x, editItem.y);
      await sleep(2000);
      const drawBtn = await c.eval(`
        (() => {
          const btn = [...document.querySelectorAll("button")].find((b) => /画一笔/.test(b.textContent));
          if (!btn) return null;
          const r = btn.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()
      `);
      if (drawBtn) {
        await c.clickAt(drawBtn.x, drawBtn.y);
        await sleep(1500);
        canvasOk = await c.eval(`!!document.querySelector("canvas")`);
        const sv = await c.eval(`
          (() => {
            const btns = [...document.querySelectorAll("button")].filter((b) => /保存/.test(b.textContent));
            const btn = btns[btns.length - 1];
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          })()
        `);
        if (sv) { await c.clickAt(sv.x, sv.y); await sleep(2000); }
        await c.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`).catch(() => {});
        const closeBtn = await c.eval(`
          (() => {
            const btn = [...document.querySelectorAll('button[aria-label="关闭画板"]')][0];
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          })()
        `);
        if (closeBtn) { await c.clickAt(closeBtn.x, closeBtn.y); await sleep(600); }
        // 保存编辑器(自动保存也行,显式点保存)
        const saveN = await c.eval(`
          (() => {
            const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("保存"));
            if (!btn) return null;
            const r = btn.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          })()
        `);
        if (saveN) { await c.clickAt(saveN.x, saveN.y); await sleep(1800); }
        const afterCanvas = await bffApi(`/api/memos/${mine.id}`);
        hasCanvasRef = /!\[画板\]|\.canvas\.png|attachments/.test(JSON.stringify(afterCanvas.data).slice(0, 4000));
      }
    }
  }
  ok(3, "编辑器画一笔+引用入正文", canvasOk && hasCanvasRef, hasCanvasRef ? "引用存在" : "无引用");
  await c.screenshot(`${SHOTS}/step3-canvas.png`);

  // 回到详情页供后续步骤
  await c.goto(`${BASE}/note/${mine.id}`, { waitMs: 2500 });

  // ---------- ④ 分享图 ----------
  const shareBtn = await c.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button,a")].find((b) => /分享/.test(b.textContent) || /分享/.test(b.getAttribute("aria-label") || ""));
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  let shareOk = false;
  if (shareBtn) { await c.clickAt(shareBtn.x, shareBtn.y); await sleep(2500); shareOk = true; }
  ok(4, "分享图入口", shareOk);

  // ---------- ⑤ 编辑改标题 → 列表同步 ----------
  // 重新进详情页,消除前面步骤(画板弹层/分享)残留状态
  await c.goto(`${BASE}/note/${mine.id}`, { waitMs: 2500 });
  // 编辑入口在详情页右上 ⋯ 菜单里(note-menu.tsx)
  const menuBtn = await c.eval(`
    (() => {
      const btn = document.querySelector('button[aria-label="更多操作"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  let editRect = null;
  if (menuBtn) {
    await c.clickAt(menuBtn.x, menuBtn.y);
    await sleep(500);
    editRect = await c.eval(`
      (() => {
        const el = [...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent.trim() === "编辑");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()
    `);
  }
  let titleOk = false;
  if (editRect) {
    await c.clickAt(editRect.x, editRect.y);
    await sleep(1500);
    await c.eval(`
      (() => {
        const t = document.querySelector("textarea");
        if (!t) throw new Error("编辑器无 textarea");
        t.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
        setter.call(t, "# 终验-改标题成功\\n\\n这一段要高亮我的文字。\\n");
        t.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()
    `);
    await sleep(400);
    const s2 = await c.eval(`
      (() => {
        const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("保存"));
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()
    `);
    if (s2) await c.clickAt(s2.x, s2.y);
    await sleep(1800);
  } else {
    console.log("详情页无编辑入口(缺口)");
  }
  await c.goto(`${BASE}/`, { waitMs: 2500 });
  titleOk = await c.eval(`document.body.textContent.includes("改标题成功")`);
  ok(5, "编辑改标题→列表同步", !!titleOk, editRect ? "" : "无编辑入口");

  // ---------- ⑥ 删除(真实鼠标全路径)+ 撤销 ----------
  const card = await c.eval(`
    (() => {
      const a = [...document.querySelectorAll("article")].find((x) => x.textContent.includes("改标题成功"));
      if (!a) return null;
      a.scrollIntoView({ block: "center" });
      const btn = a.querySelector('button[aria-label="更多操作"]');
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()
  `);
  let delOk = false;
  if (card) {
    await c.clickAt(card.x, card.y);
    await sleep(400);
    const delRect = await c.eval(`
      (() => {
        const del = [...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.trim() === "删除");
        if (!del) return null;
        const r = del.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, inView: r.top >= 0 && r.bottom <= innerHeight };
      })()
    `);
    ok(6, "菜单「删除」完整可见", !!delRect?.inView);
    if (delRect?.inView) {
      await c.clickAt(delRect.x, delRect.y);
      await sleep(500);
      const confirmRect = await c.eval(`
        (() => {
          const btn = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === "删除");
          if (!btn) return null;
          const r = btn.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()
      `);
      if (confirmRect) { await c.clickAt(confirmRect.x, confirmRect.y); await sleep(7000); }
      let gone = true;
      for (let p = 1; p <= 8; p++) {
        const { data } = await bffApi(`/api/memos?page=${p}`);
        for (const n of data.notes || []) if (deriveTitle(n.content).includes("改标题成功")) gone = false;
        if (!data.hasNext) break;
      }
      delOk = gone;
      ok(6, "删除后列表消失", delOk);
    }
  }

  // ---------- ⑦ 评论(Memos 原生 replies,PROTECTED) ----------
  // 建一条展示笔记 → 详情页评论区输入评论 → 断言出现 → 清理
  const cm = await bffApi("/api/memos", { method: "POST", body: JSON.stringify({ content: "# 终验-评论宿主\n\n评论区宿主笔记。\n" }) });
  let commentOk = false;
  let hostId = cm.data?.memo?.id || cm.data?.id || cm.data?.note?.id;
  if (hostId) {
    createdNoteIds.push(hostId);
    await c.goto(`${BASE}/note/${hostId}`, { waitMs: 3500 });
    for (let i = 0; i < 10; i++) {
      const ready = await c.eval(`!!document.querySelector('textarea[placeholder*="评论"]')`);
      if (ready) break;
      await sleep(500);
    }
    const ta = await c.eval(`
      (() => {
        const t = document.querySelector('textarea[placeholder*="评论"], textarea[placeholder*="说"], form textarea, [data-slot*="comment"] textarea');
        if (!t) return null;
        t.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
        setter.call(t, "终验-这条评论来自测试");
        t.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()
    `);
    if (ta) {
      const cb = await c.eval(`
        (() => {
          const btn = [...document.querySelectorAll("button")].find((b) => /评论|发布|发送/.test(b.textContent));
          if (!btn) return null;
          const r = btn.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()
      `);
      if (cb) { await c.clickAt(cb.x, cb.y); await sleep(1800); commentOk = await c.eval(`document.body.textContent.includes("终验-这条评论来自测试")`); }
    }
  }
  ok(7, "评论区(登录者可评)", !!commentOk);
  await c.screenshot(`${SHOTS}/step7-comment.png`);

  // ---------- 扩充:搜索 + 分页 ----------
  await c.goto(`${BASE}/?q=高亮`, { waitMs: 2500 });
  const searchOk = await c.eval(`document.querySelectorAll("article").length > 0`);
  ok("扩", "搜索命中", !!searchOk);
  const page2 = (await bffApi(`/api/memos?page=2`)).data;
  ok("扩", "分页第 2 页", Array.isArray(page2.notes), `page2 ${(page2.notes || []).length} 条`);

  const fails = results.filter((r) => !r.pass);
  console.log(`\n===== 终验汇总:${results.length - fails.length}/${results.length} 过 =====`);
  if (fails.length) for (const f of fails) console.log("失败:", f.step, f.name, f.note);
} catch (e) {
  console.error("脚本异常:", e.message);
  const fails = results.filter((r) => !r.pass);
  console.log(`已执行 ${results.length} 步,失败 ${fails.length}`);
} finally {
  // 自清理:删测试笔记 + 测试用户
  try {
    for (const id of createdNoteIds) await memosApi(`/api/memos/${id}`, { method: "DELETE" }).catch(() => {});
    for (let p = 1; p <= 10; p++) {
      const { data, ok: o } = await bffApi(`/api/memos?page=${p}`).catch(() => ({ data: {} }));
      for (const n of data.notes || []) {
        const t = deriveTitle(n.content);
        if (t.startsWith("终验-")) await bffApi(`/api/memos/${n.id}`, { method: "DELETE" }).catch(() => {});
      }
      if (!data.hasNext) break;
    }
    // 删评论宿主(p17 用 PROTECTED,PAT 可列)
    const list = await memosApi("/api/memos?pageSize=50");
    for (const n of list.data?.memos || list.data?.notes || []) {
      const t = deriveTitle(n.content || "");
      if (t.startsWith("终验-")) await memosApi(`/api/memos/${String(n.name || n.id).replace("memos/", "")}`, { method: "DELETE" }).catch(() => {});
    }
    if (typeof TEST_USER !== "undefined") await memosApi(`/api/users/${TEST_USER}`, { method: "DELETE" }).catch(() => {});
    console.log("清理完成");
  } catch {}
  await c.close();
}
