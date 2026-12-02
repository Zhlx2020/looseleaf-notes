# Phase 10a 编辑器交互修复 —— FINDINGS

日期：2026-12-01。分支：`feature/p10a`。验收服务：`http://localhost:3009`。

## A1. 圈注产生大段空白 / 幽灵字符

### 复现

真实 CDP 选中文本「圈注这段」，点击工具栏「圈注」。源码本身没有零宽字符，
`<span data-annot="circle">` 开标签与 `</span>` 闭标签却在 mirror 中分别保留
约 228px / 71px 宽；纸色文字与底色盖住了它们，但布局空间仍在。截图：
`shots/a1-circle-before.png`。

### 根因与修法

- 根因是 overlay **只隐藏颜色，不移除标签的布局宽度**；不是 `wrapAnnot` 产生了幽灵字符。
- textarea 不能局部隐藏几个字符而保持正常布局，因此 textarea 和 mirror 统一使用
  `projectEditorText` 生成的可见文本，标签从投影中完全剔除。
- `projectEditorText` 同时生成可见边界到 Markdown 源码的映射；输入、选区包裹与
  光标恢复都经这组映射往返。显式选区右边界单独保留在闭标签之前，避免连续圈注
  错包一个字符。普通文字、批注内替换、中文与撤销均有回归断言。
- 工具栏 mousedown 保持 textarea 焦点与选区；`rememberSelection` 同时接受 DOM 元素
  与 React 事件，避免把 SyntheticEvent 误当元素读取。
- `applyEdit` 用一次原生 `insertText` 替换可见区间，不先 delete 再 insert。

### 验证

`node scripts/verify-wrap.mjs`：精确保存 `<span data-annot="circle">圈注这段</span>`，
可见文字不变、overlay 贴合、无零宽空白、选区保留、再次圈注正常解包、Ctrl+Z 可用。
`node scripts/verify-editor-annot.mjs`：23/23 通过。前后对比见
`shots/a1-circle-before.png` / `a1-circle-after.png`。

## A2. 代码块语言选择与段距

### 复现

点击「代码块」只生成 ``` 骨架，没有语言入口；代码块上下 computed margin 均为 0。
截图 `a2-code-before.png`。

### 修法

- 新增局部纸签 `code-language-picker.tsx`：TypeScript / JavaScript / JSON / Python /
  Bash / Markdown / 无。选中后插入对应 ````ts` 等围栏，光标落在代码行。
- 围栏前后规范化为独立段落，各一个空行；不需要用户手打竖线或 HTML。
- `.ll-note-prose` 的直接子代码块上下 margin 为 **1.1em**，与 blockquote / pre 的
  既有正文节奏一致；首尾代码块仍归零，避免纸顶/纸底多余空白。本域 CSS 仅作用编辑器，
  没有修改 `note.css` 或 markdown 管线。

### 验证

`node scripts/verify-phase10a.mjs` 实测 TypeScript 围栏、`data-language="ts"`，
中间代码块上下 margin 均为 **17.952px**（16.32px 根字号 × 1.1）。截图：
`a2-language-picker.png` / `a2-code-spacing.png`。

## A3. Ctrl/Cmd+V 粘贴插图

### 复现

带 PNG File 的 ClipboardEvent 未被阻止，也没有上传或插图 Markdown。

### 修法

- textarea `onPaste` 只接管 clipboardData 中的 `image/*` File；纯文本与富文本维持默认粘贴。
- 复用现有 `uploadNoteImage` / `uploadAttachment` / BFF 附件代理，不在浏览器暴露 PAT。
- 上传前如尚无笔记先创建；在捕获的光标位置插入独立图片段落，原生插入保留撤销。
- 独立段落避免 Polaroid `<figure>` 嵌在 `<p>` 中，最终 console 无 hydration 错误。
- 附带修复自动保存竞态：上传创建笔记后，保存逻辑同步记录 `savedIdRef`，后续必须
  PATCH 同一 memo；否则第二次保存会走旧 POST，图片引用没有持久化。

### 验证

真实 ClipboardEvent 上传 1×1 PNG，正文只插入一次 `![p10a-paste.png](/file/attachments/…)`，
服务端同一笔记保存成功，右侧宝丽来出现。截图 `a3-paste-image.png`。

## A4. 编辑器内「画一笔」

### 复现

工具栏没有画板入口，编辑时无法画。

### 修法

- 工具栏新增「画一笔」。首次进入会先保存草稿，再打开同一 memo 的画板。
- `NoteCanvas` 增加可选 controlled open 与保存中回调；详情页原有自包含入口不变。
- 保存仍走既有 `saveDrawing` → `appendCanvasReference`，附件代理与正文宝丽来不变；
  成功后 GET 当前 memo，把服务端追加的图片引用同步回编辑器。

### 验证

CDP 在画板中实际拖出一条波浪线，保存后编辑器和 Memos 都含 `![画板](…)`；
详情页图片 `naturalWidth > 0`，笔迹清晰。截图：`a4-canvas-toolbar.png`、
`a4-canvas-open.png`、`a4-canvas-in-editor.png`、`a4-canvas-in-note.png`。

## A5. `Date.now()` 预渲染不稳定

### 复现依据

`docs/phase9c/FINDINGS.md` 记录 dev 冷预渲染 `/` 与 `/note/[uid]` 的 unstable value，
来源是两个数据模块 `formatRelative` 的 `Date.now()` 默认参数。本轮基线热缓存未再报警，
仍按已验证来源修复，不把它假称“本轮再次捕获”。

### 修法

在 `loadTimeline` / `loadWorkspaceNotes` 中先 `await connection()`，再读取**一次**
`Date.now()`，同一批笔记共享 now。时间读取属于实际请求，不进入 PPR 静态快照；
`formatRelative(iso, now)` 的纯函数接口不变。

示例编辑器初值原先在 render 中根据 `typeof window` 分支读取 URL，会造成 overlay
hydration mismatch。改用 `useSyncExternalStore`：SSR 快照为空，mount 后首帧读取样张，
没有在 effect 内同步 setState。

### 验证

`node scripts/verify-phase10a-prerender.mjs` 访问 `/` 与真实 `/note/<id>`：
console 无 Date.now / unstable value / hydration 警告。`pnpm build` PPR 通过。

## 构建、lint 与文件范围

- `pnpm build`：通过。过程中发现模板字符串中的双反斜杠反引号会被 Turbopack 生成
  非法转义；改为 `"```" + language` 拼接后，冷构建与 SSR 均通过。
- `pnpm lint`：0 error；仅仓库原有 `verify-pager.mjs` 一条与 `verify-phase8.mjs` 两条
  unused-vars warning，未改并行域。
- 最终 CDP：A1 通过；A2/A3/A4 **12/12**；纯映射 **23/23**；浏览器运行错误 0。
- 截图均存 `docs/phase10a/shots/`。
- 测试笔记按唯一前缀清理；不保留用户不可辨识的测试数据。
- 未修改 layout、首页、详情页、note.css、shelf/timeline/toc、markdown 管线或 vendored UI。
- `.env.local` 仅从主 worktree 复用本地配置，gitignore，不提交。

STATUS: DONE
