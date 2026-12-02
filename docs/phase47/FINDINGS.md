# Phase 47 FINDINGS —— 首页整体构图(三席审美会裁决)

日期:2026-12-02 | 分支:`feature/p47` | dev:3052 | STATUS: **DONE(未合并)**

处方来源:`briefs/phase47-composition.md`;会议原文:`meetings/20261202-103141-home-composition/`
(glm / kimi / qwen)。主控已统一裁决,本阶段照做、未重新设计。

## 一、逐条处方落实值

### 1. 共同顶基线

| 项 | 处方 | 落实 | 实测(1600 视口) |
|---|---|---|---|
| 顶栏落底 | y≈56 | 未动 `TopBar`(sticky `h-14` + `pt-2`,纸面底 = 56) | 56 |
| 桌面呼吸 | 24px | 网格容器 `pt-6` | 内容起于 80 |
| 左纸板首纸 | 以自身 self-start 为准 | 未动 `shelf-sidebar-v2`(p45);网格行顶 = 80 | **80** |
| 中栏首纸(写卡) | 与左纸板同线 | 去掉 `ListHeader` 纸外签头 + 列表 `ul` 的 `pt-2` + 常用标签行下移 | **80** |
| 右栏首纸(统计卡) | 与左纸板同线 | 去掉 aside 的 `pt-5`,去纸内 `pt-8`(胶带留白) | **80** |

### 2. 网格

| 项 | 处方 | 落实 |
|---|---|---|
| 容器 | `max-w-[1300px]` 居中 + `px-8` | `mx-auto grid w-full max-w-[1300px] px-8` |
| 三栏 | `232px / minmax(0,1fr) / 240px` | `sm:grid-cols-[232px_minmax(0,1fr)] xl:grid-cols-[232px_minmax(0,1fr)_240px]`(xl 以下无右栏,保持两栏) |
| 栏距 | 24px(`gap-x-6`) | `sm:gap-x-6`(纵向移动端 `gap-y-4`) |
| 旧容器 | 删 max-w-6xl / px-4 那套 | 已删;`PageFallback` 同步 |
| 1600 外边距对称 | 对称 | 左 145 / 右 145(含 10px 滚动条后布局宽 1590) |
| 中栏内容宽 | ≈716px | **716**(1600);1440 也是 716;1280 = 686(受视口上限) |

### 3. 卡片竖边笔直

先读 vendored 源码确认(不是推测):

- `src/lib/ink/paper/edges.ts` 的 `edgeSides()`:未指定的边一律 `'cut'`。
- `timeline-card.tsx` 的 scrap 变体是 `edge: { top: "torn", bottom: "torn" }` → **只有上下横边撕**;
  pad 变体走 stock 默认 `{ top: "torn" }`,同样只咬横边。
- `ROUGH.cut` 的振幅上限 ≈0.76px(亚像素),左右边读作刀切直线;卡片外层本来就是
  `li > div.w-full` 等宽容器。

**结论:不需要裁剪 / 不需要改 edge 配置** ——「横边手作、竖边刀切」已结构性成立,且没有加
`overflow-clip`(裁了会把 SVG 投影切出直边)。实测前 6 张卡右缘全部 `1149.0`(1600 视口),
含撕纸 / 订单本 / 索引卡三种变体。

### 4. 先整后散

- `cardVariant(h, position)`:第 1–3 张(position 0/1/2)强制 `index`;第 4 张起走原哈希。
- 实测前 5 张:`index, index, index, pad, scrap`。
- 写卡本身是 `index-card` 纸族(`NewNoteCard` 未动),首屏读作「一沓整齐的纸」。
- 位置参数从 `timeline-list.tsx` 的 `notes.map((note, i))` 传入;补充检索段同样从 0 起算。

### 5. 装饰预算

- 统计卡顶部 masking 胶带已删(`paper-stats.tsx` 去掉 `tape` / `tapeKind`),实测全页 `[data-slot="tape"]` = **0**。
- 首屏固定件 = 左纸板长尾夹(`binder-clip`)+ 桌面回形针(`DeskObjects`)= **2 件**。
- 撕纸卡自带的回形针保留(Phase 24 定版,≈1/3 的 scrap 卡、从第 4 张起才出现;§3.3 允许 2–3 件/屏)。
  首屏 3 张整洁卡 + 写卡上没有任何卡片夹,不占首屏预算。

### 6. 投影

三栏纸统一 `--ll-shadow-card`(现成 token):

| 纸 | 之前 | 现在 |
|---|---|---|
| 写卡 | 私设 `--ll-shadow-write`(更宽更软) | `--ll-shadow-card`(hover 加深改为现成 `--ll-shadow-lift`) |
| 笔记卡 | index→card / slip→slip / pad→pad / 撕纸→slip(随 stock) | 显式 `shadow="card"` |
| 统计卡 | `stock="paper"` → `--ll-shadow-paper` | 显式 `shadow="card"` |

实测三者 `--ll-sheet-shadow` 计算值完全一致。

## 二、需要主控裁决的一处跨分支衔接

**左纸板宽度与网格左列(232px)在本分支不一致。** 本分支基于 `212f1f4`(未含 p45):

- 本分支 `shelf-sidebar-v2` 仍是 `w-64` = **256px** → 在 232px 网格列里右溢 24px,
  恰好吃满栏距。截图里中栏卡片与侧栏纸**相接(0px)**。
- p45 分支(`5cb23a8`)把侧栏收到 **192px**(其理由是旧两栏布局 1440 下列表 ≥640)。
  p47 后中栏在 ≥1300 视口恒为 716,不再受侧栏宽度影响,所以 232 已可承受。
- 建议:**合并 p45 时把 `--sidebar-width` 调为 232px**,即可得到处方要求的 24px 栏距与
  232 / 716 / 240 的整列节奏。本阶段按所有权未动 `shelf-sidebar-v2`,也未做任何
  CSS 覆盖去「替 p45 决定宽度」。
- 若最终定 192px,则 p47 网格左列需随之改为 192,并二选一:容器收窄到 1260(中栏仍 716)
  或接受中栏变宽。当前交付严格按处方 232px。

## 三、其它说明

- **签头处理**:「全部 / 散页 / 归档」的纸外 `ListHeader` 不再显示 —— 它悬在首张纸上方,
  是三栏顶线对不齐的直接来源;当前视图已由顶栏 nav 的 `ll-swipe` 与侧栏选中态表达。
  分册名与日期筛选**保留**(`bookTitle || date` 时才渲染,Phase 13a A3 的「你在哪」反馈);
  这两种视图首张纸会下移一个签头高度(实测 ?date= 时写卡 top = 120),属功能反馈优先。
- **常用标签行**:第 1 页从列表顶部移到写卡之后(`timeline-list.tsx`),否则它垫在写卡上方,
  中栏首纸无法落在 80;第 2 页起没有写卡,仍垫顶。无标签时不渲染空行。
- **文件所有权**:处方只列了 `page.tsx / timeline-card.tsx / paper-stats.tsx / globals.css`。
  变异位置规则与标签行下移必须落在 `timeline-list.tsx`(调用 `TimelineCard` 的地方),
  做了两处最小改动并在此记录;未碰 `shelf-sidebar-v2`、editor、render-extra、annotation、
  canvas、note 页、CLAUDE.md。
- 无 console error / hydration 警告(CDP 采集,见下)。

## 四、验证

脚本:`scripts/verify-phase47.mjs`(量测 + 视口扫描 + 视图态)、`scripts/shot-phase47.mjs`(交付截图)、
`scripts/verify-phase47-book.mjs`(分册视图补测)。原始量测:`docs/phase47/measure.json`。

| 项 | 1600 | 1440 | 1280 | 1024 | 768 | 375 |
|---|---|---|---|---|---|---|
| 写卡 top | 80 | 80 | 80 | 80 | 80 | 80 |
| 统计卡 top | 80 | 80 | 80 | —(隐藏) | — | — |
| 写卡宽 | 716 | 716 | 686 | 694 | 438 | 333 |
| 横向溢出 | 无 | 无 | 无 | 无 | 无 | 无 |

视图态:`?view=loose` 无签头、写卡 80;`?page=2` 无写卡、标签行回顶部;分册 `?view=<uuid>`
签头显示(实测「手绘笔记」top=80,写卡 120);`?date=` 签头「12 月 2 日」显示。均无报错。

**构建/检查**:`pnpm build` ✓、`pnpm lint` ✓(仅 scripts/ 既有 5 条 warning,与本次无关)。

截图(`docs/phase47/shots/`):

- `home-1600-full.png` —— **1600 整页**(三栏顶线同一 y=80;第 4 张起撕纸在下半屏。
  整页用「加高视口」拍,不用 captureBeyondViewport —— 后者与 sticky 元素会产生白带 / 未绘制纸面伪影)
- `home-1600-firstscreen.png` —— 首屏(写卡 + 前 3 张整洁索引卡 + 统计卡)
- `home-1600-card4-torn.png` —— 第 4 张(pad)与第 5 张(scrap)撕边
- `home-1440-firstscreen.png`、`home-1600-bookview.png`
