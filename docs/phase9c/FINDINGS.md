# Phase 9c FINDINGS —— 渲染层与杂项域

日期:2026-12-01 · 分支:`feature/p9c` · worktree:`app-p9c` · dev server:3007(未合并)

六项全部完成,`scripts/shot-phase9c.mjs` 18/18 断言通过,`pnpm build` / `pnpm lint` 通过
(lint 仅剩 scripts/ 里 3 条既有 warning,非本域文件)。

## C1 checkbox 接入待办渲染

- vendor 官方 `checkbox`(`src/components/ui/checkbox.tsx` + `src/lib/ink/recipes/checkbox-ink.ts`),
  与 registry JSON 逐字一致;依赖(ink 引擎、draw-on-ink、shapes、fills、geom、radix-ui)均已 vendor,零新增依赖。
- 渲染管线:react-markdown `components.input` → `TaskInput`(render-extra.tsx)。
  sanitize 的 GitHub schema 强制 `input` 为 `type=checkbox` + `disabled`(`required` 会补齐),
  所以映射到的只可能是 GFM 任务列表勾选框,无歧义。
- 阅读态只读:不传 `disabled`(那会画成虚线禁用态),只传 `checked`;`tabIndex={-1}` +
  拦截点击,状态永不改变。编辑器工具栏「待办」与写模式未动。
- **hydration 策略(任务书点名要记)**:
  1. 挂载检测用 `useSyncExternalStore(subscribe=noop, getClient=()=>true, getServer=()=>false)` ——
     SSR/首帧返回 false,hydration 后返回 true;不用 `useEffect` 里 `setState`
     (仓库 eslint 的 `react-hooks/set-state-in-effect` 直接报错)。
  2. SSR/首帧渲染**原生** `<input type="checkbox" checked readOnly disabled>`,与 sanitize 产物同构,
     hydration 零 mismatch(实测控制台 0 条 hydration 警告)。
  3. mount 后换成手绘 `Checkbox`(ink 组件纯客户端测量画笔迹,参照批注组件的 post-hydration 模式),
     同时保留一个 `sr-only` 原生 input 作为 `li` 的直接子节点:
     - note.css 的 `li:has(> input[type="checkbox"])`(去列表圆点)继续命中;
     - 读屏仍能报出勾选状态;手绘盒子本身 `aria-hidden`、不可聚焦、点击无效,纯装饰。
  4. 种子用 sanitize 保留的 hast `position.start.offset`(`task:<offset>`)—— 同一勾选框刷新形状不变。
- 实测:3 个勾选框(未勾/已勾/未勾+批注)状态、ink svg、aria-hidden 全部断言通过;
  截图 `shots/1-note-task-quote.png`、`shots/2-task-checkboxes.png`(勾 = 记号笔实心 + 手绘对勾)。

## C2 quote 接入引用渲染

- vendor 官方 `quote`(`src/components/ui/quote.tsx` + `src/lib/ink/recipes/quote-ink.ts`),逐字一致。
- 渲染管线:`components.blockquote` → `QuoteBlock`:外层 `Quote`(figure)+ `QuoteText`(size=sm, tone=pencil,
  seed=引文文本 hash)。
- **两处宪法适配**(§3.1 正文层不手绘字体):
  1. 官方 `QuoteText` 自带 `font-script`(拉丁手写体),中文会 fallback 割裂 —— 映射里用 `font-body`
     + 正文行高/铅笔色覆盖,只保留手绘引号笔迹。
  2. **未分层 CSS 级联坑(实测)**:详情页正文容器 `.ll-note-prose blockquote`(note.css)是**未分层样式**,
     按 CSS 级联规则永远压过分层的 Tailwind 工具类(与特异性无关,试过 `[.ll-note-prose_&]:border-0`
     提升特异性仍输)。note.css 不在本域所有权内,所以归零左边框/换成引号留白(2.5rem)走
     **inline style**,放在 render-extra.tsx 的映射里;vendored `quote.tsx` 保持 registry 原样。
- 实测:figure/blockquote 结构、ink svg、系统字体、border-left=0 全部断言通过;
  截图 `shots/1-note-task-quote.png`(左上/右下两对手绘引号,铅笔色)。

## C3 搜索命中词官方化

- `HighlightMatches` 的 `<mark className="bg-hi-select text-ink">` →
  `bg-transparent font-bold underline decoration-marker decoration-2 underline-offset-2`(色块 → 手绘线)。
- **可读性判断:不冲突,未保留色块**。摘要/标题是 14–20px 正文层文字,记号笔橙线(`--ll-marker`)
  在纸面上对比足够,粗体进一步保证扫读;截图 `shots/3-search-hit.png` 三张卡片命中词清晰。
  实测计算样式:`background: rgba(0,0,0,0)`、`font-weight: 700`、`underline`、线色 rgb(223,107,60)。

## C4 分页禁用态修正

- `list-pagination.tsx` 给禁用钮加一组 `aria-disabled:` 工具类:
  隐藏手绘 disabled 层(虚线框)`[&>svg>g[data-layer=disabled]]:hidden`,换
  `border border-pencil-mark/40 rounded-[4px]` 浅灰实线;`pointer-events-auto` + `cursor-not-allowed`
  (Button 的 asChild 禁用逻辑仍拦截点击,href 为空不跳转)。
- `aria-disabled` 由 vendored Button 的 asChild 禁用逻辑自带,无需另加。
- 官方 pagination 组件的箭头+文字结构未动;vendored `button-ink.ts` / `pagination.tsx` 未动。
- 实测(第 2 页,下一页禁用):`aria-disabled=true`、`cursor: not-allowed`、`1px solid` 浅灰;
  截图 `shots/4-pagination-disabled.png`。

## C5 搜索空态引导

- `timeline-empty.tsx` 搜索空态在 hint 下加一行小字:「跨批注边界的词可能搜不到,试试更短的词。」
  (收窄搜索承诺;根源是服务端 `content.contains` 匹配源码字符串,见 CLAUDE.md §6.1)。
- 截图 `shots/5-search-empty.png`。

## C6 CLAUDE.md 归档

- §3.7 白名单:`checkbox` 入基础件、`quote` 入正文层信息结构,附 Phase 9c 新增理由段。
- §6.2 新增组件 backlog(第六轮会议 20261201-091424):index-card 本尊整换、desk-knob 桌面杂物开关、
  ⌘K 命令面板、flip-card 闪卡、print:hidden 打印态、font-script 拉丁铺开、dk-steps 手写序号。

## 偏差与观察

1. **quote 覆盖位置偏离任务书字面**:任务书说「详情页 blockquote 渲染换官方手绘引用线」,
   未指定覆盖手段;因未分层 CSS 级联,工具类覆盖无效,最终走 inline style(见 C2)。
2. **checkbox 的 lint 约束**:仓库 eslint 禁 effect 内同步 setState,经典 `mounted` 模式不可用,
   改 `useSyncExternalStore`(见 C1)。
3. **既有问题(非本域,未修)**:dev 模式首次冷预渲染 `/` 与 `/note/[uid]` 时,控制台报
   Next.js unstable value `Date.now()`(来源 `src/lib/memos/timeline.ts` / `workspace.ts` 的
   `formatRelative` 默认参数,PPR 相关;分页提交 0f98864 引入)。属 p9a/p9b 所有权文件,只记录。
   热缓存后的后续访问不再报;本域最终验证运行控制台 0 error / 0 warning。
4. **验证数据**:为截图在 dev Memos 建了一条测试笔记 `YkkuAgTgukiErjX5xQorTb`
   (「待办与引用渲染验收」,含任务列表+引用+批注),保留在实例中供复看。
5. **环境**:worktree 原本没有 `.env.local`,从主 checkout 复制了一份(已被 gitignore,未提交)。

## 验收清单

- [x] 分支 `feature/p9c`,分阶段 commit(73f7d44 / 8b63de4 / f534fd6 / db11de6),未合并
- [x] `pnpm build` 通过、`pnpm lint` 通过(0 error)
- [x] 截图 `docs/phase9c/shots/`:1-note-task-quote / 2-task-checkboxes / 3-search-hit /
      4-pagination-disabled / 5-search-empty
- [x] 18/18 断言通过(含 hydration 0 警告、控制台 0 error)
- [x] 文件所有权:只改了任务书允许的 9 个文件 + 新增 task-checkbox.tsx 与验证脚本

STATUS: DONE
