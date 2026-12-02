// Phase 31 演示数据:同一分册 5 条 + 散页 2 条,用于左信息栏截图与相关笔记跳转验收。
// 用法:node scripts/seed-phase31.mjs [--clean]
import { readFileSync } from "node:fs";

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const BASE = env.MEMOS_BASE_URL.replace(/\/$/, "");
const PAT = env.MEMOS_PAT;
const HEADERS = { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json" };
const TAG = "p31demo";

const SPACE = "spaces/f008a07c-c792-4320-86e1-f6b31c40aaa7"; // 手绘笔记

const BOOK_NOTES = [
  {
    content: `# 左侧信息栏:把留白变成桌面

详情页正文纸居中之后,宽屏两侧会剩下大片留白。右侧给了本篇目录,左侧一直空着。

这一篇用来验证 Phase 31 的左信息栏:元信息、同一册的最近笔记,以及纸面上的一枚回形针。

## 为什么要做信息栏

留白不是问题,空的留白才是。左栏应该像桌面上压着的一张便签:写清这篇笔记的来处,再指几条同册的路。

目录是「这篇里有什么」,信息栏是「这篇从哪里来、和谁放在一起」。前者是地图,后者是桌面的上下文。两者服务的是不同的阅读动作,所以分居左右,互不挤压正文。

## 信息从哪里来

创建时间、字数、所属分册、标签都来自 Memos 本身;相关笔记只取同一分册最近三条,不额外造数据。

所有数字走等宽数字,时间和字数右对齐,方便纵向扫读。标签与分册是可点的链接,点击后回到首页对应的筛选视图。

## 相关笔记的选择

同一分册最近三条,按创建时间倒序,排除当前这一篇。散页没有分册,就取散页里最近三条 —— 「同一册」在散页语境下就是「同一堆」。

如果这一册只有当前一篇,信息栏显示一句空状态,而不是留一个空标题。

## 与右栏的分工

右侧目录跟随滚动高亮当前章节,是横向阅读的定位器;左侧信息栏随滚动吸附在视口顶部,是纵向上下文的入口。

两张纸签都只在 1280px 以上出现,窄屏整块隐藏,正文纸始终居中。

## 结语

信息栏不只是填空:它把「这篇属于哪里、接下来读什么」放回桌面,让宽屏留白变成可用的导航。

#设计 #复盘 #${TAG}`,
  },
  {
    content: `# 目录回到右侧

官方文档站的 On this page 一直在正文纸右边,Phase 25 曾把它挪到左边,这次回到原位。

## 右侧是官方位置

右侧目录与正文的阅读顺序一致,左栏则交给信息卡。

## 黑框问题

左置时纸签外围出现一圈黑色方框,这次一并排查。

#设计 #${TAG}`,
  },
  {
    content: `# 纸与桌面的关系

手绘的前提是墨在纸上,所以纸永远是浅色,深色只交给桌面。

## 三层分区

正文层不做手绘,批注层负责笔迹,外壳层负责纸、胶带和夹子。

#手绘 #${TAG}`,
  },
  {
    content: `# 批注的存储方式

批注用 span[data-annot] 包住文字,跟着文字走,永不错位。

## 不做偏移量

文本一改偏移量就失效,中文与 emoji 的边界也不一致。

#批注 #${TAG}`,
  },
  {
    content: `# 时间线的节奏

卡片间距 20px,标题 20/28,摘要最多两行。

## 窄屏贴边

宽度不足 680px 时两侧留白收到 16px。

#时间线 #${TAG}`,
  },
];

const LOOSE_NOTES = [
  `# 散页上的一条\n\n这条笔记没有分册,用来确认散页的「同一册」回退逻辑。\n\n#${TAG}`,
  `# 另一张散页\n\n随手记下的一句话。\n\n#${TAG}`,
];

async function api(method, path, body) {
  const res = await fetch(BASE + path, { method, headers: HEADERS, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

if (process.argv.includes("--clean")) {
  const list = await api("GET", "/api/memos?pageSize=200");
  let removed = 0;
  for (const memo of list.memos ?? []) {
    if (!memo.content.includes(TAG)) continue;
    await api("DELETE", `/api/memos/${memo.name.split("/").pop()}`);
    removed++;
  }
  console.log(`removed ${removed} p31 demo notes`);
} else {
  const created = [];
  for (const note of BOOK_NOTES) {
    const memo = await api("POST", "/api/memos", { content: note.content, visibility: "PRIVATE", space: SPACE });
    created.push(memo);
  }
  for (const content of LOOSE_NOTES) {
    const memo = await api("POST", "/api/memos", { content, visibility: "PRIVATE" });
    created.push(memo);
  }
  console.log(created.map((m) => `${m.name.split("/").pop()} space=${m.space || "-"}`).join("\n"));
}
