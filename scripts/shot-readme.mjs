// README 用最终页面截图：首页 / 详情页 / 编辑器。
// 用法：node scripts/shot-readme.mjs [base] [noteId]
import { launch, sleep } from "./cdp.mjs";

const BASE = process.argv[2] ?? "http://localhost:3000";
const NOTE = process.argv[3] ?? "gosb2t5UtamV3mR3MEKC2v";
const SHOTS = "screenshots";

let port = 9380;
async function shoot(opts, url, path) {
  const c = await launch({ ...opts, port: port++ });
  const errors = [];
  c.on("Runtime.exceptionThrown", (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception"));
  c.on("Runtime.consoleAPICalled", (p) => {
    if (["error", "warning"].includes(p.type)) errors.push("console." + p.type);
  });
  try {
    await c.goto(url, { waitMs: 4000 });
    await sleep(2000);
    // 隐藏 Next 开发指示器
    await c.eval(`(() => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s); return true; })()`);
    await c.screenshot(path);
    return errors;
  } finally {
    await c.close();
  }
}

await shoot({ width: 1440, height: 900 }, `${BASE}/`, `${SHOTS}/home.png`);
await shoot({ width: 1440, height: 900 }, `${BASE}/note/${NOTE}`, `${SHOTS}/note.png`);
await shoot({ width: 1440, height: 900 }, `${BASE}/note/new?sample=1`, `${SHOTS}/editor.png`);
console.log("done");
