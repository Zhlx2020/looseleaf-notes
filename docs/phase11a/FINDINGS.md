# Phase 11a FINDINGS —— 全局 shell 官方化

日期:2026-12-01 · 分支:`feature/p11a` · worktree:`app-p11a` · dev:3010(未合并)

任务书:`briefs/phase11a-shell.md`。目标:按官方 `dk-topbar` 复刻全局 shell,做中文兼容。

## 做了什么(六项,全部落地)

### S1 顶栏官方化 —— `src/components/chrome/topbar.tsx` + `page.tsx`

官方 `TopBar.tsx` 的结构逐项照搬:

| 官方 | 本项目 | 说明 |
|---|---|---|
| `dk-topbar-wrap` sticky top + z-sticky + h-14 + pt-2 | 同 | 纸条 48px + 顶留白 8px = 56px |
| `Paper as="header" stock="slip" tilt={false} rules="none" shadow="loose"` | 同 | 米白纸条(`#fbf8f1`) |
| `LogoMark`(红封面小笔记本 SVG)+ `font-script` 「Looseleaf」 | LogoMark SVG **原样** + 「活页纸」`font-body` + `ll-riso` | **刻意差异**:中文不 font-script(风格宪法 §3.1) |
| `dk-topnav-link`:`hover:ll-swipe` + `aria-[current=page]:ll-swipe` | 同,导航项 全部/散页/归档 | 与侧栏视图同步(`?view=`) |
| `Button variant="outline"` 搜索触发 + `Kbd` Ctrl K | 同,placeholder「搜索全部笔记…」 | 中文 |
| 右侧 GitHub ghost 按钮 | 「写一张」ghost 小按钮 | 本产品的新建入口 |

**落地位置:`page.tsx`,不是 `layout.tsx`。** 与 p9b B7 的归属判断一致:顶栏读 `searchParams`(当前视图高亮),layout 级 client 组件读 searchParams 会让所有路由退回客户端渲染;而且详情页 / 编辑器是独立纸面页,不需要顶栏。`layout.tsx` 只放真正全局的 skip-link 与桌面物件。

### S2 kbd 键帽 —— `src/components/ui/kbd.tsx` + `src/lib/ink/recipes/kbd-ink.ts`(vendor)

- 上游 `Kbd`(`src/components/ui/kbd.tsx`)和它的 ink recipe(`kbd-ink.ts`)**原样 vendor**。recipe 只依赖本地已 vendor 的 `fills/geom/rng/shapes/recipes`,零新增依赖。
- `src/components/chrome/kbd.tsx` 是本域的统一出口(re-export)。
- 键帽文字是拉丁(Ctrl / K / N),保留上游 `font-hand` —— 蓝图「数字/拉丁锚点可局部保留手写体」。
- **未做**:「写一张」卡的 N 徽标(`new-note-card.tsx`)不在本域所有权内,没动。它仍是 `rounded-sm border` 的方框,与顶栏键帽不同款。建议 p11b 或后续把 `<Kbd>N</Kbd>` 换进去。

### S3 skip-link + sr-only —— `src/components/chrome/skip-link.tsx` + `layout.tsx`

- 官方 `.dk-skip` 的等价实现:`sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-(--ll-z-splash) focus:ll-swipe`。
- 放 `layout.tsx` 的 `<body>` 第一个子元素,是键盘 Tab 第一站;`page.tsx` 的 `<main>` 加 `id="main" tabIndex={-1}`,Enter 后 `<main>` 获焦、`outline: none`。
- `globals.css` 补了 `.dk-sr-only` 同名类(与官方逐条对得上),组件实际用 Tailwind `sr-only`。
- **观察**:详情页 `/note/[uid]` 的 `<main>` 没有 `id="main"`,`note/[uid]/page.tsx` 不在本域,skip-link 在详情页退化为普通 `#main` 锚点(浏览器找不到目标不跳)。建议 p11b 给详情页 `<main>` 加 `id="main" tabIndex={-1}`。

### S4 print —— `globals.css` `@media print`

官方 `docs.css` print 块的本项目适配,比官方多藏了一批「交互件」:

| 类别 | 处理 |
|---|---|
| 桌面 / 纸面 | 纯白、去纹理(`.ll-paper::before` / `.ll-face`)、去投影、去旋转 |
| 文字 | `#000`;`text-shadow: none`(riso 套印在黑白打印上是噪点) |
| 隐藏 | 顶栏(`main > div > header`,**不是裸 `header`**)、`nav`、桌面物件、tape / fastener / sticker / mascot、`svg[data-ink="sheet"|"rules"|"prop"]` |
| 首页交互件 | 「写一张」入口、搜索框、常用标签 `<details>`、卡片动作按钮、分页、列表标题「全部 · 置顶在前」 |
| 详情页交互件 | 「← 返回时间线」、「画一笔 / 分享图」、代码块 copy、批注提示行、相邻笔记翻页 |
| 布局 | `main` 作用域内取消 `max-width` / padding,列表撑满;`ul` gap 归零 |
| 分页 | `article` / `table` / code-block `break-inside: avoid`;`@page` 18mm 16mm |
| 彩色底块 | `.ll-marker-pad`(H1 马克笔垫底)→ 透明,否则黑白打印是一根灰条 |

**踩过的坑(记下来免得再犯)**:
1. 裸写 `header { display: none }` 会把详情页 `article > header`(笔记标题头)一起藏掉。改成 `main > div > header` 精确匹配顶栏。
2. `.ll-paper * { background-image: none }` 会把高亮 / 马克笔垫底 / 代码块底色全打掉。纸纹只在 `::before` / `.ll-face` 上,只动这两处。
3. 这些选择器依赖 `shelf-*` / `timeline-*` / `note-actions` 的 aria-label 与 DOM 结构(`a[aria-label="写一张新笔记"]`、`main section > h2`、`main p.border-dashed`)。那些文件不在本域,只能从 CSS 侧选。**若并行域改了这些结构,print 规则会漏**——合并后请主控跑一遍 `node scripts/verify-phase11a.mjs`。

### S5 reduced-motion + 平滑滚动 —— `globals.css` + `layout.tsx`

- `scroll-padding-top: 5rem`(sticky 顶栏 56 + 8 留白),锚点 / skip-link 聚焦时目标不被盖住。
- `scroll-behavior: smooth` **只在** `prefers-reduced-motion: no-preference` 且 `:not([data-motion="reduced"])` 下开(与官方完全一致)。
- `layout.tsx` 的 `<html>` 加 `data-scroll-behavior="smooth"` —— Next 路由切换时据此临时关平滑滚动,否则控制台报 warning。
- 上游 vendor 规则已在 reduce 下把 animation / transition 压到 0.01ms、`--ll-motion: 0`;本域没再叠加规则。
- 实测:reduce 下 `scroll-behavior: auto`、`--ll-motion: 0`;默认下 `smooth`。

### S6 桌面物件 —— `layout.tsx` `DeskClip`

- 一枚回形针,右下角 `fixed end-6 bottom-6`,48px,`lg:block`(≥1024px 才出现),`aria-hidden`、`pointer-events-none`、`print:hidden`。
- 纯 SVG,`stroke: var(--ll-pencil)`,零硬编码色。
- forced-colors 下隐掉(`globals.css`),与官方 `DeskObjects` 同等处理。
- **不做开关**(任务书明示,backlog)。

## 文件清单

**新增**
- `src/components/chrome/topbar.tsx` —— 顶栏
- `src/components/chrome/kbd.tsx` —— Kbd 统一出口
- `src/components/chrome/skip-link.tsx` —— skip-link
- `src/components/ui/kbd.tsx` —— 上游 vendor
- `src/lib/ink/recipes/kbd-ink.ts` —— 上游 vendor
- `scripts/verify-phase11a.mjs` —— 验证 + 截图
- `docs/phase11a/FINDINGS.md`、`docs/phase11a/shots/*.png`

**修改**
- `src/app/page.tsx` —— `PageHeader` 换成 `TopBar`(Suspense 包裹 + 占位),`<main>` 加 `id` / `tabIndex`
- `src/app/layout.tsx` —— skip-link、桌面物件、`data-scroll-behavior`
- `src/app/globals.css` —— scroll-padding / smooth / `.dk-sr-only` / forced-colors / print 块

**没碰**:editor 系列、shelf-*、timeline-card、toc、note/[uid]/page.tsx、note.css、markdown 管线、CLAUDE.md。

## 与官方的刻意差异(中文兼容)

| 项 | 官方 | 本项目 | 理由 |
|---|---|---|---|
| logo 文字 | `font-script` 「Looseleaf」 | 系统黑体「活页纸」+ `ll-riso` | 中文 fallback 割裂(宪法 §3.1) |
| 导航文案 | Getting started / Components / Blocks | 全部 / 散页 / 归档 | 本产品的视图就是这三个 |
| 搜索 placeholder | Search | 搜索全部笔记… | |
| Ctrl K 行为 | 开命令面板 | 聚焦列表搜索框 | 命令面板在 backlog;详情页没有列表搜索框时 `router.push("/")` 回首页再搜,保住「任意页可达」 |
| 右侧 GitHub 链接 | ghost icon → GitHub | ghost「写一张」→ `/note/new` | 本产品没有外链需求;新建入口是一等 |
| 侧栏开合按钮 | `panel-left` ghost icon | 无 | 本项目侧栏是常驻纸签栏,不可折叠 |
| LogoMark 尺寸 | 34 | 34(原样) | 圆孔用 `--ll-desk`,深色桌面下自动变深(已实测) |
| `dk-topbar` 类 | CSS 类(docs 站专属样式) | 没用 | 主控提取的 `docs.css` / `looseleaf-lib.css` 里**没有** `.dk-topbar` 的样式定义,顶栏的纸面 / 描边全部由 `Paper` 组件提供,视觉上等价 |

> **给主控**:官方 docs 站的 `dk-topbar` / `dk-topnav-link` / `dk-logo` 类的 CSS 定义不在提取范围内(两份 CSS 都搜不到)。本实现完全靠 `Paper` + Tailwind 复刻,截图与官方 flip-card 页顶栏一致。若主控后续拿到那份样式,可对比补差。

## 白名单(`kbd`)—— 需主控补 CLAUDE.md §3.7

`kbd` 是 registry 组件,**不在白名单**。本域按 Phase 5 / 9c 先例 vendor,理由:
- 键帽是**外壳层**的物件(纸上的键帽),与 button / input 同级
- 蓝图明示「kbd 键帽补」
- CLAUDE.md 在「不许碰」清单里,本域没改。**请主控在 §3.7 基础件行加 `kbd`。**

## 截图(`docs/phase11a/shots/`)

| 文件 | 内容 |
|---|---|
| 1-topbar-light.png | 顶栏浅色:logo + riso、导航当前页黄底、搜索框 + Ctrl K 键帽、写一张、右下回形针 |
| 2-topbar-nav-hover.png | 「散页」hover 马克笔横扫 |
| 3-kbd-keycap.png | 搜索框 3× 特写:`Ctrl` `K` 两枚手绘键帽(铅笔描边 + 深度阴影 + 手写拉丁) |
| 4-topbar-dark.png | 深色桌面 + 浅纸顶栏;LogoMark 圆孔变深 |
| 5-skip-link-focus.png | Tab 后 skip-link 显现,黄底横扫,盖在顶栏之上(z 1200) |
| 6-reduced-motion.png | reduce 模式(视觉与默认一致,只是关动画) |
| 7-topbar-375.png | 375:导航 / 键帽隐藏,搜索只剩 icon,logo 文字保留 |
| 8-print-preview.png | 首页 print:纯白、无装饰、无交互件、列表撑满 |
| 9-print-note.png | 详情页 print:标题在,操作 / 提示 / 翻页不印 |

> 左下角黑底「N」圆形按钮是 Next.js dev 徽标,生产模式不出现。
> 截图里的笔记是并行域(p10a/p11b)在同一个 Memos 实例上的测试数据,不是本域产物。

## 自验结果

| 验证 | 脚本 | 结果 |
|---|---|---|
| 顶栏结构 / sticky / 高度 / logo 字体与 riso / 导航 aria-current / hover ll-swipe / kbd ×2 带 ink SVG / aria-keyshortcuts / Ctrl K 聚焦 / 点搜索聚焦 / 导航切视图 / 侧栏未破坏 / 深色 / LogoMark 圆孔 / 桌面物件 / skip-link sr-only→focus 显现→Enter 跳转 / reduced-motion / scroll-padding / 375 / print ×5 / 详情页 print ×2 / 控制台 0-0 | verify-phase11a.mjs | **46/46** |
| `pnpm build` | — | 通过 |
| `pnpm lint` | — | 0 error(3 warning 全是既有脚本 verify-phase8 / verify-pager 的 unused-vars) |
| 控制台 hydration | — | 0 warning(`useSyncExternalStore` 读 `navigator.platform`,Mac / PC 键帽文案切换无 mismatch) |

## 与任务书的偏差(须给理由)

1. **顶栏在 `page.tsx` 不在 `layout.tsx`**。理由见 S1。p9b 同一判断,主控已确认过。
2. **`Kbd` 组件 vendor 到 `src/components/ui/`,不在 `src/components/chrome/`**。任务书说「新增 `src/components/chrome/kbd.tsx`」;但 `Kbd` 是上游 registry 组件(与 button / input 同级),放 `chrome/` 会让 ink recipe 的 import 路径与先例不一致。`chrome/kbd.tsx` 作为本域出口存在。
3. **「写一张」卡的 N 徽标没换键帽**(`new-note-card.tsx` 不在本域)。
4. **print 块藏的比官方多**(首页 / 详情页交互件)。官方 docs 站只有文章,没有列表 / 编辑器;本产品的列表页有搜索、分页、卡片动作,打印出来是噪音。

## 遗留 / 给主控

- `kbd` 白名单未加(CLAUDE.md 不在本域)。
- 详情页 `<main>` 缺 `id="main"`(skip-link 在详情页不跳)。
- `new-note-card.tsx` 的 N 徽标仍是方框,建议换 `<Kbd>`。
- print 规则依赖并行域的 DOM 结构,合并后重跑 `verify-phase11a.mjs`。
- 官方 `dk-topbar` CSS 定义未提取,顶栏靠 `Paper` 等价复刻。

STATUS: DONE
