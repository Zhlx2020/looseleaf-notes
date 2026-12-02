# Phase 40 首页侧栏官方化试验 —— FINDINGS

> 分支:`feature/p40` · dev:`http://localhost:3045` · **不合并**
> 状态:**DONE**(`pnpm build` / `pnpm lint` 通过;CDP 实测见下)
> 结论:v2 功能完整移植,官方 sidebar 的「便签本 + 长尾夹 + 黄马克笔选中行」成立;
> 移动端从「挤掉半屏的纸签列」变成官方 Sheet 抽屉,是本次最明确的收益。

---

## 1. 对比截图(`docs/phase40/shots/`,同视口 1440×1000 / 375×812,同数据)

| 图 | 内容 |
|---|---|
| `v1-full.png` / `v2-full.png` | 1440×1000 首页整屏(默认「全部」) |
| `v1-sidebar-all.png` / `v2-sidebar-all.png` | 侧栏特写(「全部」选中) |
| `v1-selected.png` / `v2-selected.png` | 选中态特写(点开分册「go开发」) |
| `v1-selected-full.png` / `v2-selected-full.png` | 选中后的整屏 |
| `v1-mobile.png` | 375 窄屏现状:纸签列占 176px,正文被压到每行 1–2 字 |
| `v2-mobile-closed.png` | 375 窄屏:右下浮「分册」触发按钮,正文占满 |
| `v2-mobile-drawer.png` / `v2-mobile-drawer-closeup.png` | 官方 Sheet 抽屉(288px,pad 纸 + 长尾夹 + 官方选中 mark) |

> 截图由 `scripts/shot-phase40.mjs` 生成;v1 截图是临时把 `page.tsx` 切回 v1 后拍的,
> 拍完已恢复 v2。数据在后段有并发写入(另一会话的 p41 演示笔记),因此以最后一批
> v1/v2 截图为准(全部 12 / 散页 7 / 标签 10,两侧一致)。

---

## 2. 功能移植清单(v1 → v2,逐项对应)

| 功能 | v1 实现 | v2 实现 | 验证 |
|---|---|---|---|
| 「全部」入口 + 总数 | 牛皮纸签 | `SidebarMenuButton` + 官方 mark + 徽标 | ✅ 截图;`rows[0] 全部 active` |
| 分册列表(标题 + 计数) | 每册一张纸签 | 官方 `SidebarMenu` 行 + 行内计数 | ✅ 截图 |
| 分册选中态 | 外抽 4–6px + 微旋转 | **官方 `sidebarMark`**:黄马克笔底 + 手绘括号 | ✅ `selectedRow.hasMark = true` |
| 「散页」灰白纸签 | 独立 stock | 普通行 + `file` 图标 | ✅ 截图 |
| 「归档」收纳盒 | 独立纸签 + 🗂 | 普通行 + `archive` 图标 | ✅ 截图 |
| 「+ 新分册」行内输入 | 输入框 + blur/Enter | 同左,输入框放在菜单末尾 | ✅ 打开 / Esc 关闭 |
| 防重提交守卫(p33) | `createInFlightRef` | **原样照搬**(发请求前同步置位;成功后不复位) | ✅ 代码一致 |
| 分册 ⋯:重命名 / 删除 | 签内 absolute 下拉 | 官方 `SidebarMenuAction` + **portal 下拉** | ✅ 菜单两项;对话框标题正确 |
| 重命名对话框 | 手写 modal | 原逻辑照搬 | ✅ 预填 `go开发`,取消关闭 |
| 删除分册严肃确认框 | 灰白底 / 红色实心钮 / 默认聚焦取消 | 原样照搬 | ✅ 默认焦点在「取消」,Esc 关闭 |
| 焦点归还 | p28 任务 2 | 记录 ⋯ 触发按钮,关框后归还 | ✅ `focusReturnedToAction = true` |
| 权限门禁(p28b) | `GET /api/auth/session` → ADMIN | **原样照搬** | ✅ 非登录:`actionCount=0`、无「新分册」;ADMIN:`2` 个 ⋯、有「新分册」 |
| 日历筛选(Phase 33) | `ShelfCalendar` | **复用同一组件**,放在官方 `SidebarFooter`(mt-auto),列表滚动时保持可见 | ✅ 点一天 → `?date=2026-12-01` |
| sticky 跟随 | `sticky top-14` + 内部滚动 | 同左;SidebarContent 负责滚动,日历固定在底部 | ✅ 截图 |
| 错误提示 | 侧栏底部红字 | 同左,放在菜单分组下方 | ✅ 代码一致 |
| 移动端 | 侧栏仍占一列,正文被挤压 | 官方 `Sidebar collapsible="offcanvas"` 自带 **Sheet 抽屉**(288px) | ✅ 触发 / 打开 / Esc 关闭 |
| 无障碍 | `aria-current` | `SidebarMenuButton` 未自动给 button 加 → 手动补 `aria-current="page"` | ✅ `current: "page"` |

**控制台 / hydration**:v2 桌面与移动两种视口均为 **0 error、0 hydration 警告**。

---

## 3. 新增依赖组件清单(需主控补 CLAUDE.md §3.7 白名单)

按任务书要求,白名单本分支不改。以下为本次 vendor 进仓库的新增文件:

| 文件 | 来源 | 用途 |
|---|---|---|
| `src/components/ui/sidebar.tsx` | registry `sidebar` | 官方侧栏(行模型 / 选中 mark / 移动 Sheet / 折叠) |
| `src/lib/ink/recipes/sidebar-ink.ts` | registry `sidebar` 自带 | 选中行马克笔 + 括号笔迹 |
| `src/components/ui/sheet.tsx` | registry 依赖 `sheet` | 移动抽屉 |
| `src/lib/ink/recipes/sheet-ink.ts` | registry `sheet` 自带 | 抽屉装订边笔迹(**任务书未列出,但 registry item 必需**) |
| `src/components/ui/skeleton.tsx` | registry 依赖 `skeleton` | sidebar 的骨架行依赖 |
| `src/lib/ink/recipes/skeleton-ink.ts` | registry `skeleton` 自带 | 骨架铅笔纹理(**同上,必需**) |
| `src/hooks/use-mobile.ts` | registry 依赖 `use-mobile` | 移动断点 hook |

`button` / `icon` / `input` / `paper` / `separator` / `tooltip` 已 vendor,未重复引入。
运行时依赖 `class-variance-authority`、`radix-ui` 均已在 `package.json`。

> `sheet-ink.ts` / `skeleton-ink.ts` 不在任务书的文件所有权列表里,但它们是
> `sheet.json` / `skeleton.json` 的 `files`,不加则组件无法编译。已按 registry 原样落盘。

---

## 4. 实现要点与取舍

### 4.1 为什么桌面用 `collapsible="none"`,而不是官方默认的 offcanvas

官方文档站自己就是这么放的(`03-chrome` §2.1):`Sidebar collapsible="none" stock="pad"`
作为内联纸,塞进两栏布局;`collapsible="offcanvas"` 的 `sidebar-container` 是
`position: fixed` 贴视口左缘,放进本项目居中的 `max-w-5xl` 容器会与正文错位。

移动端则**单独**渲染官方 `collapsible="offcanvas"` 实例 —— 它在 `<768px` 直接返回官方
`Sheet` 抽屉,桌面分支根本不会渲染。用 `useIsMobile` 二选一,避免同一份侧栏
(含日历与全部 ink 笔迹)在 DOM 里存在两份。

### 4.2 宽度 176 → 256 恰好补齐正文 680px

页面容器 `max-w-5xl`(1024)− 两侧 `px-8`(64)= 960;
官方侧栏 256 + `gap-6` 24 = 280;960 − 280 = **680px**,正好是布局规格里的正文最大宽。
v1 的 176px 会让正文宽到 760,反而超出规格。

### 4.3 风格宪法相关的封装层覆盖

| 官方默认 | 本分支处理 | 理由 |
|---|---|---|
| 行文字 `font-hand` | 覆盖为 `font-body` | Kevin Sans 是拉丁手写体,中文 fallback 会割裂(§3.1/§3.2-1) |
| 计数 `font-script` + `tabular-nums` | 覆盖为 `font-body` + `tabular-nums` | 数字不手绘(§3.2-7) |
| `SidebarMenuAction` 默认 `showOnHover`(`md:opacity-0`) | 常驻 `opacity-45`,hover/focus 提满 | 触屏没有 hover,否则 ⋯ 不可达(Phase 9b B1 的教训) |
| 选中行 mark | **保留官方原样** | 手绘感来自标记,不来自字形 —— 这正是要对比的部分 |

### 4.4 踩到的坑(已修)

`SidebarMenuAction.onClick` 里最初在 `setOpenMenu(updater)` 的 updater 中读
`e.currentTarget.getBoundingClientRect()`。React 合成事件在回调返回后会把
`currentTarget` 置空,而 updater 是延迟执行的 → `Cannot read properties of null`。
改为**在回调里同步取好 rect 再传进 updater**。

### 4.5 ⋯ 下拉用 portal

`SidebarContent` 是 `overflow: auto`,行内 absolute 下拉会被裁掉。
沿用 `note-menu.tsx` 的做法:`createPortal` 到 body + fixed 定位,右对齐到 ⋯,
视口底部放不下时上翻;点击外部 / Esc 关闭。

---

## 5. 风险与差异(供裁决)

1. **形态变化是整块的**:v1 是「一叠牛皮纸索引签」,v2 是「一本挂屏便签本」。
   v2 丢失了「全部 = 牛皮纸 / 散页 = 灰白纸 / 归档 = 收纳盒」三种纸材的区分,
   改成同一本 pad 上的行 + 图标。这是官方组件的形态决定的,不是移植遗漏。
2. **侧栏变宽**:176 → 256px。≥1024px 时正文正好 680;768–1024px 时正文会窄于 680
   (768 时约 424px),比 v1 更挤。若采用 v2,建议把 `md` 断点下的侧栏收起改用抽屉,
   或把页面容器放宽 —— 但这两项都超出本分支所有权。
3. **移动抽屉没有可见关闭按钮**:官方 `Sidebar` 的 SheetContent 设了
   `showCloseButton={false}` 且 `[&>button]:hidden`。关闭依赖点遮罩 / Esc
   (触屏可点遮罩)。若需要显式关闭,得在内容里自己加一行。
4. **移动触发按钮浮在右下**:为了不改顶栏(`layout`/`topbar` 不在所有权内),
   触发按钮是 `fixed right-4 bottom-5`。它会在滚动时压住一小块正文;
   正式采用时更合理的位置是顶栏 hamburger(官方文档站的做法)。
5. **桌面 ⋯ 常驻 45%** 与官方 `showOnHover` 不同,是刻意为了触屏可达。
6. **数字字体覆盖**:官方徽标用 `font-script` 写数字,本分支按宪法改回系统字体;
   如果裁决时希望「完全官方原样」,这三处覆盖(`font-hand` / `font-script` / ⋯ 透明度)
   都可以一行改回。
7. **未跑真实增删改**:管理员验证只**打开**了重命名/删除对话框与新建输入框,
   全部取消,没有创建/重命名/删除任何分册。创建路径的防重守卫是逐行照搬 p33,
   但「同名只建一个」的时序验证仍需在采用后补跑 `verify-phase33.mjs` 一类的脚本。
8. **并发数据写入**:截图期间另一会话在写 p41 演示笔记,分册/笔记计数会变;
   对比图以最后一批同时段截图为准,两侧数字一致。

---

## 6. 验收命令

```bash
# 开发
pnpm dev --port 3045

# 对比截图(先 v2,再临时把 page.tsx 切回 v1 拍 v1,拍完恢复)
VARIANT=v2 node scripts/shot-phase40.mjs
VARIANT=v1 node scripts/shot-phase40.mjs

# 功能验证(非管理员:权限门禁 / 日历 / 移动抽屉)
node scripts/verify-phase40.mjs

# 管理员路径(PAT 构造合法会话 cookie;只开不提交)
node scripts/verify-phase40-admin.mjs
```

STATUS: DONE