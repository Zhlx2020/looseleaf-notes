// 补拍:搜索态第 2 页(搜索高亮 + 分页条同框)。
import { launch } from "./cdp.mjs";

const OUT = "C:/Users/zlx/Documents/AIwork/qoder/app-paging/docs/paging/shots";
const c = await launch({ width: 1600, height: 1100 });
try {
  await c.goto("http://localhost:3005/?q=笔记&page=2", { waitMs: 3000 });
  await c.screenshot(`${OUT}/6-search-page2.png`);
  console.log("shot 6 done");
} finally {
  await c.close();
}
