// Phase 13a 小任务五条:侧栏 sticky / 删列表提示 / 标签行样式统一 /
// 官方 Empty+mascot 空态 / 页脚落款 / textureCssVars 进 <head>。
// 真实浏览器(CDP)回归 + 截图。用法: node scripts/verify-p13a-followup.mjs
import { launch, sleep } from "./cdp.mjs";

const BASE = process.env.P13A_BASE ?? "http://localhost:3000";
const EMPTY_BOOK = "f008a07c-c792-4320-86e1-f6b31c40aaa7"; // 「手绘笔记」(0 条)
const SHOTS = "docs/phase13a/shots-followup";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

const c = await launch({ width: 1440, height: 1000, port: 9363 });
const consoleIssues = [];
c.on("Runtime.exceptionThrown", (p) =>
  consoleIssues.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"),
);
c.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error" || p.type === "warning") {
    consoleIssues.push(p.args.map((a) => a.value ?? a.description ?? "").join(" "));
  }
});

try {
  /* ---------- ① 侧栏 sticky + ② 列表提示删除 + ③ 样式统一 ---------- */
  await c.goto(`${BASE}/`, { waitMs: 5000 });
  await c.waitFor(`!!document.querySelector('header input[type="search"]')`);
  await c.waitFor(`!!document.querySelector('[aria-label="分册"] [data-slot="paper"]')`);

  const navPos = await c.eval(`(() => {
    const nav = document.querySelector('[aria-label="分册"]');
    const cs = getComputedStyle(nav);
    return { position: cs.position, top: cs.top, alignSelf: cs.alignSelf };
  })()`);
  ok("侧栏 position: sticky", navPos.position === "sticky", JSON.stringify(navPos));
  ok("侧栏 sticky top = 56px(顶栏高)", Math.round(parseFloat(navPos.top)) === 56, navPos.top);
  // self-start 在不同引擎下可能计算成 start / flex-start / flow-start,只要不是 stretch 即可
  ok(
    "侧栏 self-start(否则 stretch 撑满、sticky 失效)",
    !["stretch", "auto", "normal"].includes(navPos.alignSelf),
    navPos.alignSelf,
  );

  const beforeTop = await c.eval(`document.querySelector('[aria-label="分册"]').getBoundingClientRect().top`);
  await c.eval(`window.scrollTo(0, 700)`);
  await sleep(400);
  const afterTop = await c.eval(`document.querySelector('[aria-label="分册"]').getBoundingClientRect().top`);
  const scrolled = await c.eval(`window.scrollY`);
  ok("滚动后侧栏跟随(top 不变)", scrolled > 300 && Math.abs(afterTop - beforeTop) <= 1, `scrollY=${scrolled} before=${beforeTop} after=${afterTop}`);
  await c.screenshot(`${SHOTS}/2-sidebar-sticky.png`);
  await c.eval(`window.scrollTo(0, 0)`);
  await sleep(300);
  await c.screenshot(`${SHOTS}/1-home.png`);

  const heading = await c.eval(`document.querySelector('main section > h2')?.textContent?.trim()`);
  ok("列表标题只留签头(已删「置顶在前,按时间倒序」)", heading === "全部", heading);

  // 展开标签行,统一后的样式应和顶栏搜索框一致
  await c.click(`details summary`);
  await sleep(300);
  const styles = await c.eval(`(() => {
    const input = document.querySelector('header input[type="search"]');
    const details = document.querySelector("main section details");
    const chip = details.querySelector("a[aria-pressed]");
    const cs = (el) => getComputedStyle(el);
    return {
      inputBorder: cs(input).borderTopColor,
      inputRadius: cs(input).borderTopLeftRadius,
      inputFont: cs(input).fontSize,
      detailsBorder: cs(details).borderBottomColor,
      chipBorder: cs(chip).borderTopColor,
      chipRadius: cs(chip).borderTopLeftRadius,
      chipFont: cs(chip).fontSize,
      chipBg: cs(chip).backgroundColor,
    };
  })()`);
  ok("搜索 / 标签行 / 分隔线同一铅笔灰", styles.inputBorder === styles.chipBorder && styles.inputBorder === styles.detailsBorder, JSON.stringify(styles));
  ok("搜索 / 标签同一圆角", styles.inputRadius === styles.chipRadius, `${styles.inputRadius} / ${styles.chipRadius}`);
  ok("标签字号已提到 0.8rem", styles.chipFont === "12.8px", styles.chipFont);
  await c.screenshot(`${SHOTS}/3-tags-style.png`);

  /* ---------- ④ 空态与空分册:官方 Empty + Mascot ---------- */
  await c.goto(`${BASE}/?view=${EMPTY_BOOK}`, { waitMs: 4500 });
  await c.waitFor(`!!document.querySelector('[data-slot="empty"]')`);
  const bookEmpty = await c.eval(`(() => {
    const empty = document.querySelector('[data-slot="empty"]');
    const mascot = empty.querySelector('svg[data-slot="mascot"]');
    return {
      hasEmpty: !!empty,
      pose: mascot?.getAttribute("data-pose") ?? null,
      title: empty.querySelector('[data-slot="empty-title"]')?.textContent?.trim() ?? "",
      header: document.querySelector("main section > h2")?.textContent?.trim() ?? "",
    };
  })()`);
  ok("空分册用官方 Empty", bookEmpty.hasEmpty);
  ok("空分册 mascot 姿势 = think", bookEmpty.pose === "think", bookEmpty.pose);
  ok("空分册标题点明是哪一册", bookEmpty.title.includes("手绘笔记") && bookEmpty.title.includes("还是空的"), bookEmpty.title);
  ok("空分册签头仍是分册名", bookEmpty.header === "手绘笔记", bookEmpty.header);
  await c.screenshot(`${SHOTS}/4-empty-book.png`);

  await c.goto(`${BASE}/?q=zzzznomatch`, { waitMs: 4500 });
  await c.waitFor(`document.querySelector('[data-slot="empty"]')?.textContent?.includes('没有匹配的笔记')`);
  const searchEmpty = await c.eval(`(() => {
    const empty = document.querySelector('[data-slot="empty"]');
    return {
      pose: empty.querySelector('svg[data-slot="mascot"]')?.getAttribute("data-pose") ?? null,
      title: empty.querySelector('[data-slot="empty-title"]')?.textContent?.trim() ?? "",
    };
  })()`);
  ok("搜索空态 mascot 姿势 = search", searchEmpty.pose === "search", searchEmpty.pose);
  ok("搜索空态标题", searchEmpty.title.startsWith("没有匹配的笔记"), searchEmpty.title);
  await c.screenshot(`${SHOTS}/5-empty-search.png`);

  /* ---------- ④ 页脚落款 + 桌面物件 ---------- */
  await c.goto(`${BASE}/`, { waitMs: 4500 });
  await c.waitFor(`!!document.querySelector('footer[aria-label="页脚"]')`);
  const footer = await c.eval(`(() => {
    const f = document.querySelector('footer[aria-label="页脚"]');
    const paper = f.querySelector('[data-slot="paper"]');
    return {
      text: f.textContent?.replace(/\\s+/g, "") ?? "",
      hasPaper: !!paper,
      clip: !!document.querySelector('[data-slot="desk-objects"]'),
    };
  })()`);
  ok("页脚是一张纸(Paper)", footer.hasPaper);
  ok("页脚落款文案", footer.text.includes("活页纸") && footer.text.includes("纸上有墨"), footer.text);
  ok("桌面角落回形针仍在(aria-hidden 装饰)", footer.clip);
  await c.eval(`window.scrollTo(0, document.body.scrollHeight)`);
  await sleep(500);
  await c.screenshot(`${SHOTS}/6-footer.png`);

  /* ---------- ⑤ textureCssVars 进 <head> ---------- */
  const head = await c.eval(`(() => {
    const styles = [...document.head.querySelectorAll("style")];
    const hasTexture = styles.some((s) => s.textContent.includes("--ll-tex-linen"));
    const directHtmlStyle = [...document.documentElement.children].some((el) => el.tagName === "STYLE");
    return {
      hasTexture,
      directHtmlStyle,
      bodyFirst: document.body.firstElementChild?.tagName ?? null,
    };
  })()`);
  ok("纸纹 <style> 在 <head> 内", head.hasTexture);
  ok("<html> 下不再直接挂 <style>", !head.directHtmlStyle, JSON.stringify(head));

  const hydration = consoleIssues.filter((m) => /hydration|cannot be a child of <html>|<style> cannot/i.test(m));
  ok("无 hydration / <style> 子节点警告", hydration.length === 0, hydration.slice(0, 3).join(" | "));

  const fatal = consoleIssues.filter((m) => /uncaught|hydration error|server rendered html/i.test(m));
  ok("控制台无致命错误", fatal.length === 0, fatal.slice(0, 3).join(" | "));
} finally {
  await c.close();
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} 通过`);
if (results.some((r) => !r.pass)) process.exit(1);
