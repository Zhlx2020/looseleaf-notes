// Phase 27 交付截图:注册页 / 登录页(注册互链)/ 顶栏注册入口。
// 用法: node scripts/shot-phase27.mjs
import { mkdirSync } from "node:fs";
import { launch } from "./cdp.mjs";

const BASE = process.env.BASE ?? "http://localhost:3032";
const OUT = "docs/phase27/shots";

mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1280, height: 1000, port: 9399 });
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
  await c.send("Network.enable");

  // 1) 注册页(游客)
  await c.goto(`${BASE}/signup`, { waitMs: 2800 });
  await c.screenshot(`${OUT}/1-signup.png`);
  report.signup = await c.eval(`(() => {
    const form = document.querySelector("form");
    return {
      title: document.querySelector("h1")?.textContent?.trim(),
      inputs: [...(form?.querySelectorAll("input") ?? [])].map((i) => i.name),
      hasKbd: !!document.querySelector("[data-slot=kbd]"),
      paper: !!document.querySelector("[data-slot=paper]"),
      signinLink: [...document.querySelectorAll("a")].some((a) => a.getAttribute("href")?.startsWith("/signin")),
      saysNormalUser: /普通成员/.test(document.body.textContent || ""),
    };
  })()`);

  // 2) 登录页:注册互链
  await c.goto(`${BASE}/signin`, { waitMs: 2600 });
  await c.screenshot(`${OUT}/2-signin.png`);
  report.signin = await c.eval(`(() => {
    const link = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.startsWith("/signup"));
    return { signupHref: link?.getAttribute("href") ?? null };
  })()`);

  // 3) 顶栏(游客):登录 + 注册入口
  await c.goto(`${BASE}/`, { waitMs: 3200 });
  await c.screenshot(`${OUT}/3-topbar-guest.png`);
  report.topbar = await c.eval(`(() => {
    const paper = document.querySelector('header[data-slot=paper]');
    const links = [...(paper?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
    return {
      signin: links.some((h) => h?.startsWith("/signin")),
      signup: links.some((h) => h?.startsWith("/signup")),
    };
  })()`);

  // 4) 注册页窄屏(手机)布局
  await c.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await c.goto(`${BASE}/signup`, { waitMs: 2200 });
  await c.screenshot(`${OUT}/4-signup-mobile.png`);
} finally {
  await c.close();
}

console.log(JSON.stringify({ report, consoleErrors, hydration }, null, 2));
