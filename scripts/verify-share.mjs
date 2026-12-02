// 验证分享图:打开验收页 → 生成 → 取回 PNG 落盘 → 截图。
import { writeFileSync } from "node:fs";
import { launch, sleep } from "./cdp.mjs";

const URL = "http://localhost:3002/spike-canvas";
const browser = await launch({ width: 1280, height: 1200 });
const errors = [];
browser.on("Runtime.consoleAPICalled", (p) => {
  if (p.type === "error") errors.push(p.args.map((a) => a.value ?? a.description).join(" "));
});
browser.on("Runtime.exceptionThrown", (p) => errors.push("EXCEPTION " + (p.exceptionDetails?.exception?.description ?? "")));

try {
  await browser.goto(URL, { waitMs: 2500 });
  await browser.waitFor(`!!document.querySelector('#gen-share')`);
  // 等笔记加载完
  await browser.waitFor(`!document.querySelector('#gen-share')?.disabled`, { timeout: 15000 });

  await browser.screenshot("docs/spike-canvas/_page.png");
  console.log("page shot ok");

  await browser.click("#gen-share");
  const ok = await browser.waitFor(`!!window.__shareBlob`, { timeout: 30000 });
  console.log("share blob:", ok);

  const info = await browser.eval(`(async () => {
    const b = window.__shareBlob;
    const buf = new Uint8Array(await b.arrayBuffer());
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
    return { type: b.type, size: b.size, b64: btoa(bin) };
  })()`);
  writeFileSync("docs/spike-canvas/share.png", Buffer.from(info.b64, "base64"));
  console.log("share png:", info.type, info.size, "bytes");

  // 预览区截图(整页滚到图片)
  await browser.eval(`document.querySelector('#share-preview')?.scrollIntoView({block:'start'})`);
  await sleep(400);
  await browser.screenshot("docs/spike-canvas/_preview.png");
  console.log("preview shot ok");

  console.log("console errors:", errors.length ? errors.slice(0, 8) : "none");
} finally {
  await browser.close();
}
