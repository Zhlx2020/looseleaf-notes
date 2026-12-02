// Phase 37:检查 /note/new 的 dev 控制台 / 服务端预渲染警告,以及登录态回归。
// 用法: node scripts/verify-phase37-console.mjs [base]
import { readFileSync } from "node:fs";
import { launch } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3042";
const cookieRaw = readFileSync("p37-session-cookie.txt", "utf8").trim();
const eq = cookieRaw.indexOf("=");
const cookieName = cookieRaw.slice(0, eq);
const cookieValue = cookieRaw.slice(eq + 1);

const c = await launch({ width: 1280, height: 1000 });
const messages = [];
c.on("Runtime.consoleAPICalled", (p) => {
  if (["error", "warning"].includes(p.type)) {
    messages.push(p.args.map((a) => a.value ?? a.description).join(" "));
  }
});
c.on("Runtime.exceptionThrown", (p) =>
  messages.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
);

try {
  await c.send("Network.enable");
  await c.send("Network.setCookie", {
    name: cookieName,
    value: cookieValue,
    domain: "localhost",
    path: "/",
    httpOnly: true,
  });
  await c.goto(`${BASE}/note/new`, { waitMs: 4000 });
  const editor = await c.eval(`Boolean(document.querySelector('textarea, [contenteditable="true"]'))`);
  const path = await c.eval(`location.pathname`);
  console.log("PATH", path);
  console.log("EDITOR", editor);
  console.log("CONSOLE", JSON.stringify(messages));
} finally {
  await c.close();
}
