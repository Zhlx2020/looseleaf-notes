# Phase 13c 编辑器收尾 —— FINDINGS

日期:2026-12-01。分支:`feature/p13c`。验收服务:`http://localhost:3015`(dev,未合并)。
任务书:`briefs/phase13c-editor.md`,文件所有权仅 `editor.tsx` / `editor.css` / `editor-annot.ts`。

## C1. 编辑栏字体与显示字体不统一

### 复现

编辑器 textarea 与右栏实时预览字体割裂。CDP 实测(computed style):textarea 无
`font-family` 声明,落进 **浏览器 UA 默认的 monospace**;mirror 遮蔽层一直是
`var(--font-ui-stack)` 17px/32px —— 两层都不一致,textarea 独自是等宽字体。

### 修法(`src/app/note/editor.css`)

1. `.ll-editor-area` 显式声明 `font-family: var(--font-ui-stack)` —— 根因是
   textarea 的 UA 默认字体,一行修掉。中文无法真手写,按风格宪法 §3.1 走系统
   中文字体栈;重点是**编辑与预览同字体同字号同行高,消除跳变**。
2. 新增 `.ll-editor-desk .ll-note-prose { font-size: 17px; line-height: 32px }`:
   编辑器域内预览基准(note.css 的 1.02rem/1.85 ≈ 16.32px/30.2px)对齐 textarea
   的 17px/32px。作用域限 `.ll-editor-desk`,**详情页排版(note.css)不动**;
   写入右栏与「阅读」tab 两个预览同时对齐,tab 切换也不再跳字号。
3. mirror 复核:字体/字号/行高/padding/white-space/word-break/overflow-wrap/
   letter-spacing 与 textarea 逐项 computed-style 相等(断言见验证脚本)。
   `projectEditorText` 的投影映射本轮未动,本来就对齐。

### 验证

`node scripts/verify-phase13c.mjs 3015` **15/15 通过**,含:

- textarea / mirror / 预览容器 / 预览段落 computed font-family 全相等,且为
  系统中文字体栈(非 monospace);
- textarea 与预览段落均 17px/32px;「阅读」tab 同;
- mirror 与 textarea 的 padding、换行、字距参数一致;
- console 无 error。

截图:`shots/c1-font-parity.png`(写入 tab 左右对照,左 textarea 与右预览
同字体同字号,批注在两侧都正确呈现)。

## C2. 「清批注」按钮语义晦涩

### 修法(`src/components/note/editor.tsx`)

按任务书**整键移除**:批注解包已由「同一类型再点一次 toggle」覆盖
(`wrapAnnot` 的 toggle 语义,phase10a A1 验证过),常驻的「清批注」没有
独立使用场景,还带来一键抹掉全文批注的风险。

**取舍**:没有保留「选中批注时出现的上下文清除项」——目前解包路径已足够
(光标放进去重按同类按钮即解包),为低频操作加一个条件出现的 UI 不值得;
若未来确需批量清除,再按任务书说的「选中批注时语义明确的操作」做,不回
工具栏。`clearAnnots` 库函数留在 `markdown-tools.ts`(不在本域,未删),前端
暂无调用方。

### 验证

- `scripts/verify-phase13c.mjs` 断言工具栏按钮序列为
  `高亮/圈注/下划线/删除线/涂鸦/B/I/H/列表/待办/引用/代码块/表格/插图/分隔线/画一笔/#标签`,
  无「清批注」。
- 截图:`shots/c2-toolbar.png`(工具栏去「清批注」后)。
- `verify-toolbar.mjs` / `verify-phase8.mjs` 只断言「高亮/表格/代码块」存在,
  不受影响,未回归。

## 附带修复:?sample=1 示例预填失效(本阶段发现,先于本轮就存在)

验收截图需要示例内容,发现 `?sample=1` 打开后编辑器是空的 —— **与本轮 C1/C2
改动无关**(C1 只动 CSS)。根因:`useState(initialContent)` 只取首次 render 的值,
而 `useSyncExternalStore` 的客户端快照要等 mount 后重新 render 才到达(React 19
水合保留既有 state),示例永远赶不上 useState 的初始化。

修法:`editor.tsx` 增加 effect,按 `initialContent` 显式同步一次
(`sourceRef.current` 非空说明用户已开始写,不覆盖)。

回归:`verify-wrap.mjs`(真实选区圈注 → 保存源码 → 解包 → 原生撤销)在 3015
通过;`verify-editor-annot.mjs` 23/23;测试笔记已按唯一前缀清理(CLEANED 1)。

## 构建、lint 与文件范围

- `pnpm build` 通过;`pnpm lint` 0 error(仅 `verify-pager` / `verify-phase8`
  两条仓库原有 warning,未改并行域)。
- 改动文件:`src/app/note/editor.css`、`src/components/note/editor.tsx`,
  新增 `scripts/verify-phase13c.mjs` 与本目录文档。render-extra、pager、
  workspace、note 页、note.css、topbar、page.tsx、shelf-sidebar、timeline、
  vendored UI 均未触碰;`markdown-tools.ts` 未改。
- `.env.local` 从主 worktree 复用,gitignore,不提交。
- 分阶段 commit:任务书收录 → C1 → C2 → 示例预填修复 → 本文档;**不合并**。

STATUS: DONE
