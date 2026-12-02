// Phase 51 验收 —— 编辑器插图上传改走同源 Route Handler(multipart),传 >1MiB 图片。
// 这是画板同一个根因(Next 16 RSC 扛不住超长 base64 单参数)的另一条路径。
import { launch, sleep } from "./cdp.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = JSON.parse(readFileSync(process.env.PHASE51_STATE ?? join(process.env.TEMP, "phase51-state.json"), "utf8"));
const BASE = process.env.APP_BASE ?? state.base;
const SHOTS = "docs/phase51/shots";
const PORT = 9344;

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const browser = await launch({ width: 1440, height: 1000, port: PORT, hideScrollbars: false });
  await browser.send("Network.enable");

  // 走真实登录页拿新会话(Memos 的 JWT 只有 15 分钟有效)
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

  const requests = [];
  browser.on("Network.requestWillBeSent", (p) => requests.push({ method: p.request?.method, url: p.request?.url }));

  await browser.goto(`${BASE}/note/new?edit=${encodeURIComponent(state.noteId)}`, { waitMs: 3000 });
  await browser.waitFor(`document.querySelector('input[type="file"]') !== null`);

  /* ---------- 在浏览器里造一张 >1MiB 的 PNG,塞进文件输入框 ---------- */
  const made = await browser.eval(`(async () => {
    const c = document.createElement("canvas");
    c.width = 1400; c.height = 1400;
    const g = c.getContext("2d");
    const img = g.createImageData(1400, 1400);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = Math.random() * 255;
      img.data[i + 1] = Math.random() * 255;
      img.data[i + 2] = Math.random() * 255;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    // 先把光标放进正文末尾(编辑器按选区插入;真实用户是点过输入框的)
    const ta = document.querySelector("textarea");
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const input = document.querySelector('input[type="file"]');
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "phase51-test.png", { type: "image/png" }));
    input.files = dt.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return { size: blob.size };
  })()`);
  check("插图:浏览器侧生成了 >1MiB 的 PNG", made.size > 1024 * 1024, `${(made.size / 1024 / 1024).toFixed(2)} MiB`);

  /* ---------- 等上传 + 插入正文 ---------- */
  await browser.waitFor(`document.body.innerText.includes("phase51-test.png") || /!\\[phase51-test\\.png\\]/.test(document.querySelector("textarea")?.value ?? "")`, { timeout: 40000 });
  await sleep(2500);

  const body = await browser.eval(`(() => {
    const ta = document.querySelector("textarea");
    return { value: ta ? ta.value : "", uploading: !!document.querySelector('button[aria-label="插图"]')?.disabled };
  })()`);
  check("插图:正文里出现图片引用", /!\[phase51-test\.png\]\(\/file\/attachments\//.test(body.value), body.value.slice(-120));

  const postReq = requests.find((r) => r.method === "POST" && r.url.includes(`/api/memos/${state.noteId}/image`));
  check("插图:经同源 Route Handler(multipart)上传", !!postReq, JSON.stringify(postReq ?? requests.slice(-6)));

  /* ---------- 等自动保存落库 ---------- */
  await sleep(2500);
  const memo = await (await fetch(`${BASE}/api/memos/${state.noteId}`, { headers: { cookie: state.cookie } })).json();
  const content = memo?.note?.content ?? "";
  const ref = /!\[phase51-test\.png\]\(\/file\/attachments\/([^)]+)\)/.exec(content);
  check("插图:服务端正文已落库", !!ref, content.slice(-140));
  const att = (memo?.note?.attachments ?? []).find((a) => a.name.endsWith(ref?.[1] ?? " "));
  check("插图:附件已保存且 >1MiB", !!att && Number(att.size) > 1024 * 1024,
    att ? `${(Number(att.size) / 1024 / 1024).toFixed(2)} MiB` : "没找到附件");

  /* ---------- 详情页能渲染出来 ---------- */
  await browser.goto(`${BASE}/note/${state.noteId}`, { waitMs: 2500 });
  const rendered = await browser.eval(`(() => {
    const img = document.querySelector('[data-slot="polaroid-image"] img') || document.querySelector('.ll-note-prose img');
    return { hasImg: !!img, src: img ? img.getAttribute("src") : null };
  })()`);
  check("插图:详情页渲染出图片", rendered.hasImg === true, JSON.stringify(rendered));
  await browser.screenshot(`${SHOTS}/image-uploaded.png`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 通过`);
  await browser.close();
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error("验收脚本异常:", e);
  process.exit(1);
});
