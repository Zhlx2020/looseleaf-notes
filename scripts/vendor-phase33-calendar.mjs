// Phase 33:把官方 registry item(calendar.json)里的文件落进仓库。
// 用法:node scripts/vendor-phase33-calendar.mjs <path-to-calendar.json>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const src = process.argv[2];
if (!src) throw new Error("用法: node scripts/vendor-phase33-calendar.mjs <calendar.json>");
const item = JSON.parse(readFileSync(src, "utf8"));
for (const file of item.files) {
  mkdirSync(dirname(file.path), { recursive: true });
  writeFileSync(file.path, file.content, "utf8");
  console.log(`vendored ${file.path} (${file.content.length} chars)`);
}
console.log(`dependencies: ${(item.dependencies ?? []).join(", ")}`);
