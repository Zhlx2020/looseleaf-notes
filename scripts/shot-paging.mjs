// Phase 8 分页截图:分页条、第 2 页内容、搜索+分页、分册视图分页。
// 用法: node scripts/shot-paging.mjs
import { mkdirSync } from "node:fs";
import { launch } from "./cdp.mjs";

const OUT = "C:/Users/zlx/Documents/AIwork/qoder/app-paging/docs/paging/shots";
const BASE = "http://localhost:3005";
const BOOK = "ee6b0138-cccd-4378-901c-bfc181fed392"; // 分页演示
mkdirSync(OUT, { recursive: true });

const c = await launch({ width: 1600, height: 1100 });
try {
  // 1) 首页第 1 页(分页条在第 1 页底部)
  await c.goto(`${BASE}/`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/1-page1.png`);
  console.log("shot 1 done");

  // 2) 第 2 页内容(证明真分页非前端切片)
  await c.goto(`${BASE}/?page=2`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/2-page2.png`);
  console.log("shot 2 done");

  // 3) 搜索 + 分页组合(「笔记」命中 > 20)
  await c.goto(`${BASE}/?q=笔记`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/3-search.png`);
  console.log("shot 3 done");

  // 4) 分册视图分页(「分页演示」22 条)
  await c.goto(`${BASE}/?view=${BOOK}`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/4-book.png`);
  console.log("shot 4 done");

  // 5) 分册第 2 页(下一页置灰)
  await c.goto(`${BASE}/?view=${BOOK}&page=2`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/5-book-page2.png`);
  console.log("shot 5 done");

  // 6) 搜索 + 分页组合:第 2 页(高亮与分页条同框)
  await c.goto(`${BASE}/?q=笔记&page=2`, { waitMs: 3000 });
  await c.screenshot(`${OUT}/6-search-page2.png`);
  console.log("shot 6 done");
} finally {
  await c.close();
}
