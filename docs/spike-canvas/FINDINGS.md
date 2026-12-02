# Phase 4 交付记录 —— 手绘画板与分享图

> 日期:2026-11-30 · 环境:Memos 26.11.3(8081)/ Next 16.4.6 / @usememos/canvas 26.11.3
> 验收脚本:`scripts/verify-canvas.mjs`、`scripts/verify-share.mjs`、`scripts/inspect-scene.mjs`
> 截图:`board.png`(画板)、`board-reopened.png`(重开)、`board-export.png`(挂到 memo 上的那张 PNG)、`share.png`(分享图)

---

## 1. 交付了什么

### 1.1 画板 `<NoteCanvas noteId={...} />`

`src/components/canvas/note-canvas.tsx`

自包含:入口按钮、弹层、工具栏、加载、保存全在组件内。集成方只需要:

```tsx
<NoteCanvas noteId={note.id} />
```

| prop | 作用 |
|---|---|
| `noteId` | memo id(不带 `memos/` 前缀) |
| `label` | 入口按钮文案,默认「画一笔」 |
| `className` | 追加到入口按钮 |
| `onSaved` | 保存成功回调 |
| `onReady(handle)` | 画布挂载完成,给出 `@usememos/canvas` 的 `CanvasHandle`(外部工具栏 / 自动化验收用) |

工具:选择、自由笔迹、橡皮、矩形、椭圆、直线、箭头、文字、平移;
7 色笔、3 档粗细、撤销 / 重做、保存、关闭(有未保存改动时二次确认)。

**样式**:入口按钮与弹层边框属于外壳层(手绘描边);画布是用户内容,不叠加贴纸/胶带。
工具按钮的标签用系统中文字体覆盖了 `Button` 默认的 `font-hand` —— 中文不套拉丁手写体(风格宪法 §3.2)。

### 1.2 分享图 `shareNoteImage(note): Promise<Blob>`

`src/lib/share/index.ts`

```ts
const blob = await shareNoteImage({ content: note.content, createTime: note.createTime, id: note.id });
downloadShareImage(blob, "note.png");   // 可选:触发下载
```

另有 `shareNoteSvg(note)`(拿矢量 SVG,调试用)。

支持的内联批注(与 Phase 3 的存储约定一致):
`<span data-annot="highlight|circle|underline|scribble">` 与 `<s>` / `<del>` / `<strike>`。
正文块:标题、段落、列表、代码块;内联 `**粗体**` 与 `` `代码` ``。

---

## 2. 画布持久化往返:无损

### 2.1 链路

```
打开  → loadDrawing(noteId)          (Server Action)
      → 找到 memo 上文件名以 .canvas.png 结尾的附件
      → 服务端带 PAT 拉 /file/attachments/<id>
      → 客户端 readScenePng(blob) → setScene()
保存  → handle.exportPng()           (PNG 里嵌了场景 JSON 块)
      → data URL → saveDrawing()     (Server Action)
      → POST /api/attachments:upload(分块协议)
      → PATCH /api/memos/<id>?updateMask=attachments(整体替换,剔除旧画板附件)
```

### 2.2 实测结果

| 检查 | 结果 |
|---|---|
| 场景元素 | 画 4 个(笔迹 / 矩形 / 箭头 / 文字),保存后重开仍是 4 个,**类型顺序完全一致** |
| `appState.handDrawn` | 保存前 `true` → 重开后 `true` |
| `appState.viewBackgroundColor` | `#f8f5ee`(与页面纸色一致) |
| 附件字节 | 52,807 字节,`type=image/png` |
| 场景块 | PNG 里能搜到 `memos-canvas` 关键字,`readScenePng` 成功解析 |
| Memos 侧 | `memo.attachments` 里能看到该附件,且 `memo` 字段指回本条 memo |
| 控制台 | 0 条 error / warn |

**结论:往返无损,可以继续编辑。** 场景嵌在 PNG 文本块里,不是一张死图。

### 2.3 几个实测出来的契约细节

- **`updateMask=attachments` 是整体替换**,不是追加。所以保存时先读现有附件、剔除旧的 `.canvas.png`、再放新的那一条;用户自己挂的其他附件不受影响。
- **附件的 `filename` 在 PATCH 时改不动**。PATCH 只认 `name`(附件 id),传改名的对象回去,Memos 仍然返回旧文件名。
- **附件下载需要 PAT**:匿名请求 `/file/attachments/<id>` 返回 401。所以读回也必须在服务端做。
- 保存用的是「上传新附件 + 替换列表」,旧附件对象会留在 Memos 存储里成为孤儿。要清理得另外调 `DELETE /api/attachments/<id>`(本轮没做,见 §6)。

---

## 3. 分享图:尺寸与清晰度

| 项 | 值 |
|---|---|
| 逻辑尺寸 | 720 × 956(内容自适应高度) |
| 输出像素 | **1440 × 956**(2x) |
| 文件 | PNG,约 800 KB |
| 中文 | 系统字体栈,`<text>` 矢量排版,2x 下笔画清晰 |
| 批注 | 复用页面同一套 ink recipes(highlight / underline / circle / scribble / strike),视觉一致 |
| 纸面 | Looseleaf 的纸纹 data URI 平铺 + 一层斜向柔光,不是纯色 |

**为什么走 SVG → 光栅化**:批注笔迹本来就是 SVG 路径;纸纹是 data URI PNG;文字用 SVG `<text>` 由浏览器排版。
把这三样合成一张独立 SVG,再用 `Image` + `canvas.drawImage` 输出 PNG,比在 canvas 2D 里重写排版/笔刷可靠得多。

**必须做的 token 解析**:独立 SVG 里 `var(--ll-*)` 不生效,所以渲染前用 `resolveTokens()` 从当前文档 computed style 读回实色替换(思路同上游 `sticker-board` 的 `resolveTokens`)。

### 3.1 实测:哪些东西能穿过 SVG-in-`<img>`

| 能力 | 结果 |
|---|---|
| 中文 `<text>`(系统字体栈,含 `ui-sans-serif` / `system-ui`) | ✅ 正常 |
| `<pattern>` 里嵌 data URI PNG 纸纹 | ✅ 正常 |
| `<mask>` + 灰度 grain 纹理 | ✅ 正常 |
| `mix-blend-mode: multiply` | ✅ 生效(高亮叠在纸上会变深) |
| 文件体积 | 纸纹层数直接决定 PNG 大小:fibre+relief+cloud ≈ **2.1 MB**,只留 fibre ≈ **0.8 MB** |

**取舍**:分享图只用 `fibre` 一层纸纹。三层叠上去观感差别很小,但 PNG 从 0.8MB 涨到 2.1MB —— 传播场景不值得。

---

## 4. 遇到的问题与解决

### 4.1 弹层被页面内容盖住(必须修)

Looseleaf 的 `Paper` 带 `isolation: isolate`,会在自身建立**层叠上下文**。
`<NoteCanvas>` 被放在笔记页的 Paper 里,弹层即使 `z-index: 1000` 也只在那个上下文里比较,
会被 DOM 顺序靠后的兄弟 Paper 盖住(实测 `elementFromPoint` 在画布上命中的是页面的 `<pre>`)。

**修法**:弹层用 `createPortal` 挂到 `document.body`。
集成时**不要**去掉这个 portal,否则在不同页面结构下还会复发。

### 4.2 `"use server"` 模块只能导出 async 函数

`src/lib/canvas/actions.ts` 一开始导出了 `CANVAS_SUFFIX` 常量和几个 interface,构建报
`The module has no exports at all`。常量与类型挪到 `src/lib/canvas/constants.ts` 后正常。

### 4.3 React Compiler 的 lint 规则

项目开了 React Compiler。两条规则会拦:
- `react-hooks/set-state-in-effect`:不能在 effect 里同步 `setState` → 把「打开时重置状态」移到点击处理器,effect 里只在 `await` 之后 setState。
- `react-hooks/preserve-manual-memoization`:手写 `useCallback` 里引用了会被编译器改写的值 → 干脆去掉 `useCallback`,用普通函数。

### 4.4 CDP 的鼠标事件驱动不了自由笔迹(只影响验收脚本)

用 `Input.dispatchMouseEvent` 发拖拽:矩形/箭头能画出来(它们只靠 down+up),
但**自由笔迹一个点都采不到**(引擎在 `pointermove` 里采样,`getCoalescedEvents()` 对 CDP 合成事件的返回不被采信)。

验收脚本改用**合成 `PointerEvent`** 直接打到画布元素上,与真实指针事件走同一条处理路径,笔迹就正常了。
这是测试工具的限制,不是产品问题 —— 真实鼠标 / 触控笔没有这个现象。

### 4.5 分享图的字体栈必须是实字体栈

SVG 脱离文档后 `var(--font-ui-stack)` 不生效,`font-family` 里写了变量会退回默认字体,
断行测量(canvas `measureText`)和最终渲染会用两套字体,导致换行位置对不上。
现在 `resolveShareTokens()` 会把 `--font-ui-stack` 读成字符串再写进 SVG。

### 4.6 画布纸色用 `--ll-paper` 而不是宪法表里的 `#FAF6EC`

`CLAUDE.md §3.5` 写纸面 `#FAF6EC`,但 `globals.css` 当前 `--ll-paper` 是 `#f8f5ee`(Looseleaf 自己的值)。
画板如果硬写 `#FAF6EC`,会和页面纸面差一档,弹层里出现两种暖白。
**所以画布纸色运行时从 `--ll-paper` 解析**,保证「画布主题跟项目纸面一致」。
`#FAF6EC` 只作为拿不到 CSS 时的兜底。这个不一致留给 Phase 5 统一(改 token 还是改宪法表,二选一)。

### 4.7 其他小坑

- Server Action 的参数走 RSC 序列化,传 data URL 字符串最省心;画布 PNG 实测 ~50KB,远低于默认 body 限制。
- `readScenePng` 对没有场景块的 PNG 返回 `{ scene: null, reason }`,不会抛异常 —— 所以可以安全地兼容「附件是普通图片」的情况(本轮没做降级,见 §6)。
- 画布的撤销/重做可用性没有事件通知,只能在 `onChange` 和手动撤销后各同步一次。

---

## 5. 对集成的提醒

1. `<NoteCanvas>` 放进任何 `Paper` 里都可以(弹层已经 portal 出去)。
2. 分享图的入参只需要 `content` / `createTime` / `id`;`content` 必须是 **BFF 剥离元数据之后**的正文(`note.content`)。
3. 分享图必须在**浏览器**里生成(要 canvas、`Image`、computed style)。SSR 调用会抛错。
4. 如果笔记页以后要加「分享」按钮,直接用 `shareNoteImage` + `downloadShareImage` 即可,不需要再碰画板那套。
5. 批注的 tone/weight 目前用固定默认值(高亮 yellow、圈注/下划线/涂鸦 ink、删除线 red)。如果 Phase 3 允许用户选笔色,这里要跟着传参。

---

## 6. 已知限制(明确没做)

- **旧附件不清理**:每次保存都会上传一条新附件,旧的 `.canvas.png` 从 memo 列表里摘掉,但文件仍留在 Memos 存储。要清理得加 `DELETE /api/attachments/<id>`。
- **附件不是画板时不做降级**:如果 `.canvas.png` 里没有场景块(比如被别的工具覆盖过),当前会当成空白画布,不会把那张图当底图。`insertImage(blob, { background: true })` 可以补,本轮没接。
- **分享图只认本模块自己的轻量 Markdown 解析**:表格、引用块、脚注、任务列表等不渲染。这是刻意的 —— 分享图不需要成为第二个渲染器。
- **没有做移动端专属交互**:画布本身支持触控(引擎自带),但弹层尺寸按桌面调的。

---

## 7. 范围说明(本轮新增了三个位置之外的文件,请复核)

BRIEF 划的独占目录是 `src/components/canvas/**`、`src/lib/canvas/**`、`src/lib/share/**`。
为了让功能真正跑通,另外新增了:

| 文件 | 为什么 |
|---|---|
| `src/app/spike-canvas/page.tsx` | 验收页(画板 + 分享图预览)。**可随时删除**,不影响组件 |
| `scripts/verify-canvas.mjs`、`scripts/verify-share.mjs`、`scripts/cdp.mjs`、`scripts/inspect-scene.mjs`、`scripts/seed-share-note.mjs`、`scripts/probe-attachments.mjs` | 可复现的验收脚本(无 puppeteer/playwright,直接用 Node 内置 WebSocket 驱动 CDP) |
| `.env.local`(未提交,已在 `.gitignore`) | 从 `../app/.env.local` 复制,dev server 需要 |

**没有改** `src/app/note/**`、`src/lib/markdown/**`、`src/components/annotation/**`、`src/lib/memos/*`、`src/app/api/**`、`src/app/page.tsx`、`src/components/timeline-*`、`src/components/index-card.tsx`、`package.json`、`next.config.ts`。

持久化没有新增 Route Handler(那属于 Phase 1 的 `src/app/api/**`),而是用了 **Server Action**:
`src/lib/canvas/actions.ts` 带 `"use server"`,PAT 仍只在服务端。

---

## 8. 复现方式

```bash
pnpm dev -p 3002
node scripts/seed-share-note.mjs          # 建一条带批注的 memo,输出 id
# 把 id 填进 src/app/spike-canvas/page.tsx 的 DEFAULT_ID
node scripts/verify-canvas.mjs            # 画 → 存 → 查附件 → 重开
node scripts/verify-share.mjs             # 生成分享图,落盘 docs/spike-canvas/share.png
node scripts/inspect-scene.mjs <memoId>   # 直接解析附件里的场景
```
