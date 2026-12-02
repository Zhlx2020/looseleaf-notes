# Phase 26 编辑器滚动布局修复 —— FINDINGS

日期:2026-12-01。分支:`feature/p26`。验收服务:`http://localhost:3031`。

## 复现(用户实测两条)

1. 长文写入后,编辑器随内容整体增高,预览被顶到页面下方;页面上滑后工具栏离开视口,
   滚动回来才能点。
2. 工具栏区域出现滚动条(横向溢出时);宽屏本不该有。

## 根因

- **编辑器没有视口高约束**:`<main>` 是 `min-h-dvh`(内容可无限长),纸面与网格都是
  内容驱动高度,textarea 用 `min-h-[56vh] + resize-y`,整个文档随正文增长。工具栏只是
  纸面里的普通块,自然被页面滚动带走。
- **工具栏滚动条**:`overflow-x-auto` 按规范会把另一轴计算成 `auto`,而 globals.css 给
  所有元素设了 `scrollbar-width: thin`,于是窄屏(纸面内容宽 < 整行工具宽)出现可见横向
  滚动条;纵向也可能被内容高度挤出滚动条。1440 宽下工具栏实际不溢出(1088/1088),
  说明用户看到的是窗口较窄时的状态。

## 修法

只改了 `src/components/note/editor.tsx` 与 `src/app/note/editor.css`;
`src/app/note/new/page.tsx` 不需要布局壳改动。

### 1. 视口高 + 两栏独立滚动

- `<main>`:`min-h-dvh overflow-x-clip` → `flex h-dvh flex-col overflow-hidden`;内层容器
  `flex-1 min-h-0 flex-col`。整页不再滚动。
- `Tabs` 根与纸面:显式 `flex min-h-0 flex-1 flex-col`;纸面 `overflow-hidden`,把剩余高度
  交给内容区。
- 写入 `TabsContent`:`flex min-h-0 flex-col`;工具栏 `shrink-0` 固定在纸面顶部(普通
  flex 顶栏,不是覆盖内容的 sticky),下方网格 `min-h-0 flex-1 grid-rows-1`。
- 左栏(编辑器):`ll-editor-writing min-h-0`;textarea `h-full resize-none`,去掉
  `min-h-[56vh]`。textarea 自身是左栏的滚动容器,`onScroll → syncMirrorScroll` 的
  `translate(-scrollLeft, -scrollTop)` 逻辑原样保留,overlay 继续跟随。
- 右栏(实时预览):`min-h-0 overflow-y-auto`;阅读 tab 同样 `min-h-0 flex-1 overflow-y-auto`。
  两栏各自滚动,互不带动,工具栏位置恒定。
- 网格高度用 `grid-rows-1`(`minmax(0, 1fr)`)锁死,否则 grid 轨道按内容撑高、把纸面
  顶出视口。

### 2. 工具栏与编辑区滚动条

- 工具栏:`overflow-y-hidden` + `scrollbar-width:none` + `::-webkit-scrollbar{display:none}`。
  窄屏仍可横向滚(滚轮 / 触控板 / Shift+滚轮),只是不画滚动条;桌面宽屏不溢出。
- **textarea 滚动条也隐藏**:这是 overlay 对齐的必要条件,不是审美选择。经典滚动条会
  占掉 textarea 的内容宽度,而 mirror 没有滚动条 —— 两边换行点会错开,遮蔽笔迹随之错位。
  实测隐藏后 `offsetWidth - clientWidth = 0`。滚轮与光标跟随仍可滚动。
- 同时把 `.ll-editor-area` / `.ll-editor-mirror` 的 `text-wrap` 钉死为 `wrap`:textarea 默认
  `wrap`,mirror 会继承 `body` 的 `text-wrap: pretty`,长段落可能出现不同断行点。

## 验证

真实 Chrome CDP(`--hide-scrollbars` 已关闭,滚动条可见),视口 1440×1000,长文含高亮/
下划线批注、列表、代码块。会话用 PAT 铸 `ll_session`,测试笔记结束即删除。

`RESULT 25/25`,关键量测:

| 项 | 结果 |
|---|---|
| 页面自身滚动 | `documentElement.scrollHeight = 1000 = innerHeight`,窗口 `scrollTo(0,600)` 后 `scrollY=0` |
| 左栏 / 右栏 | `clientH 711`,内容滚高 `4440 / 5132`,各自 `overflow-y:auto` |
| 左栏滚动 720 | toolbar `top 176 → 176`;mirror `translateY=-720`;按钮 `elementFromPoint` 命中工具栏 |
| 右栏滚动 460 | 左栏 `scrollTop` 仍 720,工具栏位置不变 |
| textarea 滚动条 | `offsetWidth - clientWidth = 0`,`scrollbar-width: none` |
| 工具栏滚动条 | `offsetHeight - clientHeight - 1px 边框 = 0` |
| 窄屏 900 | 工具栏 `scrollWidth 855 / clientWidth 762` 确实溢出,但无任何可见滚动条 |
| overlay | 可见文本与 textarea 完全一致;视觉行数 137 vs 138(差 1 行为 textarea 末尾空行);`text-wrap` 两边均 `wrap` |
| 阅读 tab | 全宽 1088、`clientH 750 / scrollH 2480` 独立滚动,无工具栏,页面仍不滚动 |
| 浏览器错误 | 0 |

截图(`docs/phase26/shots/`):

- `1-long-write-top.png` —— 长文初始态,工具栏在纸面顶部,左右两栏并存
- `2-both-columns-scrolled.png` —— 左栏滚到 720、右栏滚到 460,工具栏仍在原位
- `3-narrow-toolbar-no-scrollbar.png` —— 900px 宽工具栏横向溢出但无滚动条
- `4-overlay-after-scroll.png` —— 滚动后高亮遮蔽仍精确贴合文字
- `5-read-tab.png` —— 阅读 tab 全宽、内部独立滚动

## 构建、lint 与范围

- `pnpm build`:通过(TypeScript、静态生成均通过)。
- `pnpm lint`:0 error;仅仓库既有 `verify-pager.mjs` / `verify-phase8.mjs` /
  `verify-user-flow.mjs` 的 unused-vars warning,未改并行域。
- 未修改 layout、首页、详情页、`note.css`、markdown 管线或 vendored UI。
- 已知既有问题(非本阶段引入):登录态访问 `/note/new` 时 dev 会打印
  `Date.now()` unstable value 预渲染告警(Phase 10a/23 已记录),浏览器运行错误为 0。
- `.env.local` 仅从主 worktree 复用本地配置,gitignore,不提交。

STATUS: DONE
