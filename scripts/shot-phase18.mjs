// Phase 18 交付截图 + 量测:页脚单横线、标签链接行。
// 用法: node scripts/shot-phase18.mjs
// 临时建一张带 3 个标签的短笔记来演示链接行,截图后删除(唯一前缀 p18-shot- 便于排查)。
import { launch } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3023";
const OUT = "docs/phase18/shots";
const MARK = "p18-shot-" + Date.now().toString(36);

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(body)}`);
  return body;
}

// 一张短笔记:标题 + 一句正文 + 三个标签(标签行有多个链接才像一个「链接行」)。
const created = await api("/api/memos", {
  method: "POST",
  body: JSON.stringify({
    content: [
      "# 详情页标签行演示",
      "",
      `这一段用来核对页脚:正文结束后,时间·字数上方只有一条横线。(${MARK})`,
      "",
      "#排版 #手绘笔记 #中文标签",
    ].join("\n"),
  }),
});
const id = created.note.id;

const c = await launch({ width: 1440, height: 1100, port: 9368 });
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
  await c.goto(`${BASE}/note/${id}`, { waitMs: 3200 });

  // 1) 标签链接行(顶部)
  await c.screenshot(`${OUT}/1-tag-link-row.png`);
  report.tags = await c.eval(`(() => {
    const row = document.querySelector(".ll-note-tags");
    if (!row) return null;
    const links = [...row.querySelectorAll("a")];
    return {
      count: links.length,
      texts: links.map((a) => a.textContent.trim()),
      hrefs: links.map((a) => a.getAttribute("href")),
      style: links[0] ? (() => {
        const s = getComputedStyle(links[0]);
        return {
          color: s.color,
          fontWeight: s.fontWeight,
          textDecoration: s.textDecorationLine,
          thickness: s.textDecorationThickness,
          offset: s.textUnderlineOffset,
          background: s.backgroundColor,
          boxShadow: s.boxShadow,
          paddingInline: s.paddingInline,
        };
      })() : null,
    };
  })()`);

  // 2) 标签 hover:颜色加深 + 下划线加粗
  const tagRect = await c.rect(".ll-note-tags a");
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: tagRect.x, y: tagRect.y, button: "none" });
  await new Promise((r) => setTimeout(r, 500));
  await c.screenshot(`${OUT}/2-tag-link-hover.png`);
  report.tagHover = await c.eval(`(() => {
    const a = document.querySelector(".ll-note-tags a");
    const s = getComputedStyle(a);
    return { color: s.color, thickness: s.textDecorationThickness };
  })()`);

  // 3) 页脚:滚到底,量横向分隔线数量
  await c.goto(`${BASE}/note/${id}`, { waitMs: 2200 });
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await new Promise((r) => setTimeout(r, 600));
  await c.screenshot(`${OUT}/3-footer-single-line.png`);
  report.footer = await c.eval(`(() => {
    const article = document.querySelector("main article");
    const footer = article.querySelector("footer");
    const actions = [...article.children].find((el) => el.querySelector('[data-slot]') || el.querySelector("button"));
    // 文章内所有「上边框」元素(页脚以上到正文以下的分隔线)
    const lines = [...article.querySelectorAll("*")].map((el) => {
      const s = getComputedStyle(el);
      const top = parseFloat(s.borderTopWidth) || 0;
      const bottom = parseFloat(s.borderBottomWidth) || 0;
      if (!top && !bottom) return null;
      return {
        tag: el.tagName.toLowerCase(),
        cls: (el.className || "").toString().slice(0, 60),
        top, bottom,
        isFooter: el === footer,
      };
    }).filter(Boolean);
    const footerRect = footer.getBoundingClientRect();
    // 页脚与其下方操作区之间是否还有第二条线
    const between = [...article.querySelectorAll("*")].filter((el) => {
      const s = getComputedStyle(el);
      if (!(parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== "none")) return false;
      const r = el.getBoundingClientRect();
      return r.top >= footerRect.bottom - 2;
    }).map((el) => ({ tag: el.tagName.toLowerCase(), cls: (el.className || "").toString().slice(0, 60) }));
    return {
      footerHasTopBorder: getComputedStyle(footer).borderTopWidth,
      footerHasBottomBorder: getComputedStyle(footer).borderBottomWidth,
      lines,
      linesBelowFooter: between,
    };
  })()`);
} finally {
  await c.close();
  await api(`/api/memos/${id}`, { method: "DELETE" }).catch((e) => console.error("cleanup failed:", e.message));
}

console.log(JSON.stringify({ mark: MARK, report, consoleErrors, hydration }, null, 2));
