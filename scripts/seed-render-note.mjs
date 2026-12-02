// 建一条 Phase 13b render 验收用测试笔记(含 h2/h3 + ul + ol + ---,足够长以便测滚动),验收完即删。
// 输出 id 到 stdout 与 scripts/seed-render-id.txt
import { readFileSync, writeFileSync } from "node:fs";

const env = readFileSync(".env.local", "utf8");
const BASE = env.match(/MEMOS_BASE_URL=(.*)/)?.[1]?.trim();
const PAT = env.match(/MEMOS_PAT=(.*)/)?.[1]?.trim();

const section = (n) => `## 第 ${n} 节

第 ${n} 节的正文,用来撑高页面、验证目录的滚动跟随。

- 无序要点甲
- 无序要点乙

1. 有序步骤一
2. 有序步骤二
`;

const content = `# 渲染层验收

用于 Phase 13b 渲染层三条归一验收的测试笔记,验收完即删。

## 无序列表

- 纸永远是浅色,深色只作用在桌面
- 批注是内联包裹,不是绝对定位覆盖层
- 数字不手绘,日期要能扫读

## 有序列表

1. 第一步:搭骨架
2. 第二步:做批注
3. 第三步:打磨细节

## 分割线

---

上面这条线应该是手绘虚线,而不是系统细实线。

### 三级标题

三级标题用于验证目录的缩进与跟随滚动。

${Array.from({ length: 8 }, (_, i) => section(i + 1)).join("\n")}`;

const res = await fetch(`${BASE}/api/memos`, {
  method: "POST",
  headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" },
  body: JSON.stringify({ content, visibility: "PRIVATE" }),
});
const memo = await res.json();
if (!res.ok) {
  console.error("create failed", res.status, memo);
  process.exit(1);
}
const id = memo.name.split("/").pop();
writeFileSync("scripts/seed-render-id.txt", id);
console.log(id);
