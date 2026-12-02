// 无头 Chrome 截图 —— 验证时间线真的渲染出卡片(不是白屏)。
// 用法: node scripts/shot.mjs <url> <outfile> [height]
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const url = process.argv[2] ?? "http://localhost:3000/";
const out = process.argv[3] ?? "shot.png";
const height = process.argv[4] ?? "1400";
const width = process.argv[5] ?? "1280";

mkdirSync(dirname(out), { recursive: true });

// 用 --dump-dom 拿渲染后的 DOM,再单独截图
const args = [
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--hide-scrollbars",
  `--window-size=${width},${height}`,
  "--virtual-time-budget=8000",
  "--run-all-compositor-stages-before-draw",
  `--screenshot=${out}`,
  url,
];

const child = spawn(CHROME, args, { stdio: ["ignore", "pipe", "pipe"] });
let err = "";
child.stderr.on("data", (d) => (err += d.toString()));
child.on("close", (code) => {
  if (code !== 0) {
    console.error("chrome exit", code, err.slice(0, 800));
    process.exit(1);
  }
  console.log("screenshot ->", out);
});
