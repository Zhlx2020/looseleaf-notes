# Phase 13a FINDINGS —— 首页布局修复(用户实测 3 条)

日期:2026-12-01 · 分支:`feature/p13a` · worktree:`app-p13a` · dev:3013(未合并)

任务书:`briefs/phase13a-home.md`。用户实测三项全部修复,真实浏览器回归 23/23,控制台 0 error。

## A1. 首页搜索 + 写一张重复 → 收敛为一份

**取舍(任务书给了两案,选后者并给理由)**:

- **搜索**:顶栏由 p11a 的「outline 触发按钮(聚焦列表框)」升级为**真输入框**,列表区 `ShelfSearch` 从 `page.tsx` 删除 —— 全页只剩顶栏一份搜索入口。
- **写一张**:**保留列表置顶空白卡,删除顶栏按钮**。理由:任务书优先案是「保留顶栏按钮、删列表空卡」,但 `timeline-list.tsx` / `new-note-card.tsx` 在 p13b/p13c 的禁改清单里,本域删不了;而 §3.11 的新建入口规格(置顶空白卡、N 快捷键、光标在闪、不做 FAB)正是定义在空白卡上的 —— 删顶栏按钮恰好回到宪法原案,且空态页(TimelineEmpty)仍有「写下第一张」兜底,任何视图都有新建入口。**这是任务书明确允许的「反之」案。**

顶栏输入框的行为(与原列表框逐条对齐):

| 行为 | 实现 |
|---|---|
| 提交 | 200ms 防抖 → `/?q=`,view/tag 随 URL 保留(**分册内搜索仍限本分册**) |
| placeholder 随视图 | 全部/散页/归档/分册四态,让「范围联动」可见 |
| 清空 | 有词时键帽换 × 按钮;点了之后 q 从 URL 移除、输入框跟清 |
| Ctrl/⌘ K | 聚焦输入框本体 + 全选(原来 querySelector 找列表框的路子随列表框删除而废弃) |
| 键帽提示 | 无词时显示 Ctrl K 键帽(pointer-events-none),有词时让位给 × |

**两个实现要点(记下来免得再犯)**:

1. **`react-hooks/set-state-in-effect` 在本仓库是活的**(eslint-config-next 16 带 react-hooks v6 规则,p11a FINDINGS 提示过、这次实测坐实)。输入框的「URL 追上后清 draft」用 effect 写会直接 lint error;改用 React 官方推荐的**渲染时调整 state** 范式(`prevQ` 存上一次 qParam,渲染期间 `if (prevQ !== qParam) { setPrevQ; setDraft(null) }`),零 effect、零 lint 报错。
2. **WebKit 原生搜索取消按钮会和我们自定义的 × 叠成两个 ×**(截图实测)。在 input 的 className 里用 Tailwind 任意变体就地隐藏:`[&::-webkit-search-cancel-button]:hidden`,不动 globals.css(不在本域所有权)。

## A2. 纸签栏长尾夹丑 → 全部去掉,「全部」回归一条短胶带

用户原话「黑色类似夹子很丑」。任务书给了两案:「回归短胶带」或「只保留『全部』一个物件、其余素签」,**实做是两案的合并**:p9b 加在每张签顶的 `binder-clip` Fastener **全部移除**,只在「全部」签顶保留一条 `Paper tape="top"` 的短胶带(ia-spec 原案),其余素签。

- 固定件总数比 p9b **少**(4-5 个夹 → 1 条胶带),不违反宪法 §3.3 数量纪律(每屏 ≤2-3)。
- 胶带走 `Paper` 自带的 `tape` prop(kind 默认 masking,64×20),不是新加的装饰件;`calm:` 下 Paper 自己会藏。
- 侧栏 `pt-8`(给夹子手柄留位)收到 `pt-5`(给胶带探出留位)。
- `ShelfTab` 加了可选 `tape?: boolean` prop,默认 false,只有「全部」传。

## A3. 点击「手绘笔记」无效 → onClick 漏传,已修

**根因就一个**:`shelf-sidebar.tsx` 的 `books.map` 里,`ShelfTab` 只传了 `onRename`/`onDelete`,**没传 `onClick`** —— 分册签的按钮是 `<button onClick={undefined}>`,点什么都不会路由。「散页」「归档」当时传了,所以只有分册签无效。已补 `onClick={() => goto(book.id)}`。

配套补的三件:

1. `goto` 换视图时 `sp.delete("page")` —— 旧页码对新范围可能越界(如在第 2 页点进 0 条分册)。
2. `page.tsx` 的 `ListHeader` 在分册视图**直接显示分册名**(原来一律显示「分册」二字)—— 0 条的分册进入后,签头 + 空态双重反馈「你在哪」。
3. 空态反馈由现有 `TimelineEmpty` 承担(「纸上还空着」+ 闪标 + 「写下第一张」),实测 0 条的「手绘笔记」点击后:URL `?view=<uuid>`、签头「手绘笔记」、空态纸出现、侧栏签 `aria-current`、顶栏 placeholder 变「在这个分册里搜索…」。

**没发现的坑(实测排除)**:分册过滤 `space == 'spaces/<uuid>'`、空视图渲染本身都没问题,唯一断点就是漏传的 onClick。

## 验证(`scripts/verify-phase13a.mjs`,CDP 真浏览器)

23/23 通过,控制台 error 0:

| 组 | 覆盖 |
|---|---|
| A1 ×7 | 全页 search input 恰 1 个且在顶栏;顶栏无 `/note/new` 裸链接;空白卡恰 1 个;真实键入「第一张」→ URL q= → 服务端有命中;× 清空 → q 移除 + 输入框跟清;Ctrl K 聚焦 |
| A2 ×3 | 侧栏 binder-clip = 0;tape = 1 且在「全部」签上 |
| A3 ×9 | 0 条分册点击 → `?view=<uuid>` + 签头分册名 + 空态纸 + aria-current + placeholder 联动;分册内搜索 URL 带 view 且无命中(限本分册);「散页」「归档」可达 |

`pnpm build` 通过、`pnpm lint` 通过(3 warning 全是 verify-pager/phase8 既有 unused-vars)。

**过程坑**:第一轮 A3 验证超时,根因不是代码 —— 是后台 dev server 到时限被杀。重启后全绿。排查这类「点击无效」先确认 server 活着。

## 截图(`docs/phase13a/shots/`)

| 文件 | 内容 |
|---|---|
| 1-home-dedupe.png | 去重后首页:顶栏单一搜索框(有词态,单个 ×)、无顶栏写一张、列表单一空白卡、侧栏无夹子 |
| 2-sidebar-tape.png | 新侧栏固定件:只有「全部」一条短胶带,其余素签(搜索空态) |
| 3-book-empty.png | 0 条分册空态:签头「手绘笔记」、选中签外抽、空态纸 + 闪标、placeholder「在这个分册里搜索…」 |

## 文件清单

**修改**(全部在任务书所有权内)
- `src/components/chrome/topbar.tsx` —— A1:搜索输入框化、删「写一张」、Ctrl K 改聚焦本体
- `src/app/page.tsx` —— A1:删列表搜索框;A3:签头显示分册名
- `src/components/shelf/shelf-sidebar.tsx` —— A2:去长尾夹、全部签 tape;A3:onClick、goto 清 page

**新增**
- `scripts/verify-phase13a.mjs`、`docs/phase13a/FINDINGS.md`、`docs/phase13a/shots/*.png`
- `briefs/phase13a-home.md`(任务书收录,随分支)

**没碰**(p13b/p13c 并行所有):editor、render-extra、pager、timeline-list、new-note-card、note 页、note.css、globals.css、CLAUDE.md。

## 遗留 / 给主控

- `shelf-search.tsx` 的 `ShelfSearch` 组件本体还在(`page.tsx` 已不再引用),`HighlightMatches` 仍被列表命中高亮用。下次有人动 shelf 域时可删 `ShelfSearch` 本体。
- 原列表搜索框的「输入框与 URL 失同步」老毛病(点顶栏 tabs 清 q 后列表框文字残留)随组件删除而消失;顶栏输入框已用渲染时调整范式修掉同类问题。
- p11a print 块引用的 `a[aria-label="写一张新笔记"]`(空白卡)仍在,print 规则不受影响;顶栏搜索框在 `print:hidden` 的顶栏内,无需新增 print 规则。

STATUS: DONE
