# Phase 5 打磨实测记录

> 执行日期:2026-11-30
> dev server:端口 3003(任务书指定)。Memos:`http://localhost:8081`。
> 改动全部留在工作树(分支 `feature/polish`),未提交。

---

## 0. 零 HTML 编辑器(BRIEF-editor,最高优先级)

用户补充任务 4(见 `BRIEF-editor.md`,乱码需 UTF-8 读取):**不能靠用户写 HTML**,批注/表格/代码插入都要走按钮。这条修正了此前「纯 Markdown 输入」的隐含假设。

### 0.1 选区包裹(写模式主路径)

| 项 | 结果 |
|---|---|
| 高亮包裹 | ✅ `选中这段` → `<span data-annot="highlight">选中这段</span>`,光标移到包裹末尾,零误伤 |
| 中文选区 | ✅ `天气很好` → `<span data-annot="circle">天气很好</span>` |
| emoji 选区 | ✅ `☕️` → `<span data-annot="highlight">☕️</span>`(UTF-16 偏移正确) |
| 跨行选区 | ✅ `\n第二行\n` → `<span data-annot="underline">\n第二行\n</span>` |
| 连续 5 次嵌套 | ✅ 高亮→圈注→下划线→删除线→涂鸦 层层嵌套,无误伤 |

**实现**:`src/lib/markdown-tools.ts`(纯字符串变换)+ `editor.tsx` 的 `applyEdit`。

**撤销栈关键实测(重要)**:
- ❌ `textarea.setRangeText(next, 0, length, "end")` 全文替换**不产生 undo 记录**(实测:undo 后 value 不变,redo 反而叠加)。
- ✅ 用 `document.execCommand("delete")` 删选区 + `document.execCommand("insertText", false, text)` 插入,**各自产生 undo 记录**,Ctrl/Cmd+Z 一次就能撤销整次包裹(实测恢复原文)。
- textarea 必须**非受控**(`defaultValue`,不用 `value={content}`),否则 React 重渲染会覆盖 native value、破坏 undo 栈。

### 0.2 工具栏(一行,可横向滚动)

17 个按钮:`高亮/圈注/下划线/删除线/涂鸦 | B/I/H | 列表/待办/引用 | 代码块/表格/插图/分隔线 | #标签 | 清批注`。

| 按钮 | 实测 |
|---|---|
| 表格 | ✅ 插入 3×3 GFM 骨架,光标落第一格(selStart=2) |
| 代码块 | ✅ 插入 ```` ``` ```` 围栏,光标居中 |
| 批注 ×5 | ✅ 无选区时 no-op(空选区不产生空标签) |

**图标说明**:Looseleaf ink 图标库**没有** highlight/strike/scribble 的专用图标(已实测 grep `src/lib/ink/art/icons/`),所以批注按钮用**纯文字标签**,不用 Icon(避免 MISSING 问号占位)。这符合「工具栏是功能文案」的定位。

### 0.3 预览态纸签(第二路径)

预览态选中文字 → 纸签弹出 → 点击映射回源码包裹(`content.indexOf(text)` 取首个出现)。这是**尽力而为**路径,BRIEF-editor 明确写模式选区包裹是主路径(零歧义)。

---

## 1. 富文本渲染(BRIEF-richer A/B + BRIEF-images F)

### 1.1 代码块(任务 A)

验收笔记 `kKgjMmxb8ZfZBq4Hf8Ak5F`(见 `scripts/seed-phase5.py`)含两个代码块:

| 项 | 结果 |
|---|---|
| `ts` 代码块 | ✅ 渲染成 `CodeBlock`,`data-tone="dark"`,语法高亮正常 |
| 无语言代码块 | ✅ 渲染成纸框(`text` 标签),无高亮 |
| sanitize 放行 `language-*` class | ✅ 见下「schema 实测」 |
| 控制台 error/warn | ✅ 0 条 |

**schema 实测**:`hast-util-sanitize@5.0.2` 的 `defaultSchema` **已内置** `code: [['className', /^language-./]]`(见 `node_modules/.pnpm/hast-util-sanitize@5.0.2/.../lib/schema.js:37`),`pre`/`code`/`table`/`thead`/`tbody`/`tr`/`th`/`td` 都在默认 `tagNames` 里。所以代码块语言 class **本来就放行**;我仍显式写了 `code: [["className", /^language-./]]` 以不依赖默认值,未额外放宽 style / 事件属性。

**mdast-util-to-hast 实测**:fence 语言由 `mdast-util-to-hast/lib/handlers/code.js` 写到 `code.properties.className = ['language-<lang>']`,`<pre>` 是无属性的包裹层。所以 `components.pre` 从 `node.children[0]`(code 节点)读语言与文本,正确。

### 1.2 表格(任务 B + 补充任务 3 sticky 定版)

| 项 | 结果 |
|---|---|
| GFM 表格渲染 | ✅ 映射到 `Table`/`TableHeader`/`TableBody`/`TableRow`/`TableHead`/`TableCell` |
| `align` 属性 | ✅ `th`/`td` 的 `align="left|center|right"` 转 `text-center`/`text-end` |
| sticky 阈值 | ✅ `tbody` 行数 ≥ 8 时 `sticky`,否则平铺(10 行表格触发) |
| sticky 表头位置 | ✅ `position: sticky; top: 0`,背景 `--ll-table-bg` 纸色(`rgb(251,246,233)`) |
| 滚动容器 | ✅ `containerClassName="max-h-72"`(18rem) |

**已知问题**:`TableHeader` 用了 `bg-(--ll-table-bg,var(--ll-card))` 的 Tailwind 任意值语法,而 globals.css 里**没有定义 `--ll-table-bg`**。Tailwind v4 会把 `bg-(--ll-table-bg,var(--ll-card))` 编译成 `background-color: var(--ll-table-bg, var(--ll-card))`,`--ll-table-bg` 未定义时回退到 `var(--ll-card)`(实测 sticky 表头背景 `rgb(251,246,233)` 正是 `--ll-card` 的值),所以**回退路径可用,表头不透明**,功能正常。若想显式控制纸色,可在 globals.css 加 `--ll-table-bg: var(--ll-paper)`。

### 1.3 图片(任务 F1)

| 项 | 结果 |
|---|---|
| `![alt](https://...)` | ✅ 渲染成 `Polaroid`,`label` = alt,seed 用 URL hash,两张图不同倾斜 |
| 相对路径 `/file/attachments/...` | ✅ 白名单放行(`src.startsWith("/")`) |
| `http:` 图片 | ✅ 拒绝(见下) |
| `javascript:` 图片 | ✅ 拒绝(见下) |

**图片地址约束实测**:两层防护:
1. **rehype-sanitize 层**:我把 `protocols.src` 收紧为 `["https"]`(默认是 `["http","https"]`)。这样 `http:` 与 `javascript:` 的 `src` 在 sanitize 阶段就被剥掉。
2. **渲染层**:`render-extra.tsx` 的 `safeImageSrc` 只放行相对路径(`/` 开头)与 `https:`,其余降级成「(图片地址被拒绝:<原地址>)」的纯文字。

验收笔记里 `![http 图片](http://example.com/x.png)` 与 `![javascript 图片](javascript:alert(1))` 在详情页都降级成了 alt 文字,无 `<img>` 生成。

**Memos 附件绑定约束(实测新发现)**:Memos 对正文里的**本地图床引用**有校验 —— 写 `![x](/file/attachments/<id>/x.png)` 但该附件 id **未绑定到本 memo** 时,`POST /api/memos` 返回 `400 code:9 "managed image attachment ... must be bound to the memo"`。所以「先插图后保存」的路径不成立,**必须先创建 memo → 上传附件挂到 memo → 再在正文里引用**(编辑器 `upload-image.ts` 正是这个顺序)。

### 1.4 段落包裹图片的非法嵌套修复

`![alt](url)` 单独成段时,react-markdown 会把 `<img>` 放进 `<p>`,而 `Polaroid` 是 `<figure>`(块级),会产出 `<p><figure></figure></p>` 的非法嵌套。`render-extra.tsx` 加了 `Paragraph` 组件:段落只含一个 img 时直接返回 children(不包 `<p>`)。

---

## 2. 侧边索引(任务 D)

| 项 | 结果 |
|---|---|
| H2/H3 提取 | ✅ `extractHeadings` 从正文提取,SSR 阶段就有内容 |
| 锚点 id 匹配 | ✅ `headingId`(文本 hash)在 Toc 与正文 h2/h3 两侧一致 |
| 点击滚动 | ✅ 平滑滚动到对应标题(top≈286px,视口内) |
| 当前章节高亮 | ✅ IntersectionObserver(`rootMargin: -10% 0 -70% 0`) |
| 窄屏隐藏 | ✅ `hidden xl:block`(375px 下 `display:none`) |
| 不占正文列宽 | ✅ Toc `absolute left-full ms-6`,正文 640px 布局不变 |

**关键发现(必须注意)**:详情页容器是 `@container mx-auto max-w-3xl`,**容器被 `max-w-3xl`(768px)压住,Tailwind v4 的 `@xl:` 是「容器查询」(不是视口断点),永远达不到大屏**。所以侧边索引和状态贴纸的显隐**不能**用 `@xl:`,改用**视口断点** `xl:`(1280px)。这修正了原详情页里 `hidden @xl:block`(状态贴纸)的错误 —— 它之前其实从未在宽屏显示过。

---

## 3. 上一篇 / 下一篇(任务 E)

| 项 | 结果 |
|---|---|
| 数据来源 | ✅ `listMemos` 按时间倒序,取当前条的前后条(服务端) |
| 箭头 | ✅ `arrow-left`/`arrow-right`(手绘 Icon) |
| 边界 | ✅ 最新一条无「下一篇」、最早一条无「上一篇」,缺省侧留空 |
| 样式 | ✅ 两个文字链 + 箭头,虚线分隔线,不是卡片 |

实测:验收笔记(最新)只显示「上一篇 → 手绘风的排版笔记」,右侧空。

---

## 4. 面板切换(任务 C)

### 4.1 编辑器「写入 / 预览」

| 项 | 结果 |
|---|---|
| Tabs 切换 | ✅ `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent`(radix) |
| 预览批注渲染 | ✅ 预览态 `NoteContent` 渲染高亮/圈注/删除线(3 个批注组件) |
| 切换方式 | ⚠️ radix Tabs 需要真实点击(或 `data-state` 判定),脚本里 `el.click()` 不触发切换 —— 是测试脚本问题,不是组件问题 |

### 4.2 详情页「排版视图 / 原文」切换

**未做**(低优先级)。已在正文下方放了「常驻批注提示」,详情页正文较长时,排版视图已足够;原文视图需要额外的 Markdown 源码展示,收益有限。见 §7 遗留问题。

---

## 5. 新建入口 + 编辑器(BRIEF 任务 0)

### 5.1 新建入口

| 项 | 结果 |
|---|---|
| 空白卡置顶 | ✅ `NewNoteCard`,高 88px、内边距 20×24、左侧 24px 铅笔、「写一张」18px/600、右侧「N」 |
| 整卡可点 | ✅ `<Link href="/note/new?sample=1">` |
| 不悬浮吸顶 | ✅ 在时间线列表第一条,随滚动 |

### 5.2 编辑器 `/note/new`

| 项 | 结果 |
|---|---|
| 纯 Markdown 单栏 | ✅ textarea,17px/32px,`min-h-[56vh]` |
| 不设标题框 | ✅ 无标题输入,沿用推导标题 |
| 400ms 防抖自动保存 | ✅ 实测:输入 → 400ms → POST → Memos 原样存储(含批注 HTML) |
| placeholder | ✅ 「从今天卡住我的一件事写起…」 |
| SAVED 圆章 | ✅ 保存成功显示 `.ll-saved-stamp`(绿色圆章,rotate -8°),1.4s 后消失,不是 Toast |
| 预填示例 | ✅ `?sample=1` 时预填 `SAMPLE_DRAFT`(含高亮/圈注/删除线) |

**自动保存实测**:输入 `# 实测保存\n\n这一段会自动保存。加上<span data-annot="highlight">一个高亮</span>批注。` → 1.8s 后 Memos 里出现新 memo,`content` 与输入完全一致(`matches: true`)。已删除该实测 memo。

### 5.3 空状态

| 项 | 结果 |
|---|---|
| 空白卡 560×300 | ✅ `TimelineEmpty` 重写,「纸上还空着。」+ 光标闪烁 + 「先写一句…」 |
| 「写下第一张」按钮 | ✅ 40px 强调色,指向 `/note/new?sample=1` |
| 「看看批注示例」 | ✅ 指向 `/note/sample`(本地只读样张,不写 Memos) |

### 5.4 详情页常驻批注提示

✅ 正文下方常驻一行「提示:在编辑器的『预览』里选中文字…」,不只在选中时出现。

---

## 6. 集成 Phase 4(BRIEF 任务 1)

| 项 | 结果 |
|---|---|
| 画板入口 | ✅ `NoteCanvas` 接进详情页操作区(「画一笔」按钮) |
| 分享图按钮 | ✅ `shareNoteImage` + `downloadShareImage` 接进详情页(「分享图」按钮) |
| 样式约束 | ✅ 操作区不叠加贴纸/胶带,画板自身已足够 |

**NoteCanvas 集成说明**:NoteCanvas 自带打开/保存链路(Server Action `saveDrawing`/`loadDrawing`),外部只需 `<NoteCanvas noteId={...} label="画一笔" />`。分享图 `shareNoteImage` 是 `"use client"`,在浏览器里跑,`downloadShareImage` 触发下载。

---

## 7. 打磨项实测

### 7.1 深色桌面 + 恒浅纸 ✅

| 场景 | 桌面 | 纸 | 结果 |
|---|---|---|---|
| 时间线浅色 | `#a8c8bb` | `#f8f5ee` | ✅ |
| 时间线深色 | `#2a2723` | `#f8f5ee` | ✅ |
| 详情页深色 | `#2a2723` | `#f8f5ee` | ✅ |

实现:globals.css 末尾 `@media (prefers-color-scheme: dark)` 里给 `.ll-timeline-desk`/`.ll-note-desk` 设 `--ll-desk: #2a2723` + `--ll-shadow-k: 1.6`(深底上加重投影,否则浅纸淡投影看不见)。纸色 token 不可切换,描边绑定纸色。

### 7.2 装饰数量收敛 ✅

- 时间线卡片**移除**状态贴纸(原一屏 7 张卡 7 个贴纸,违反「贴纸每屏最多一个」)。状态只在详情页展示。
- 详情页:一张纸 + 一枚状态贴纸(52px 已在原实现) + 一条胶带,符合「每屏 ≤2-3 装饰」。
- 页头:一张纸。新建卡:一张索引卡(无贴纸)。

### 7.3 错误态分层 ✅

`TimelineError` 重写:
- 友好提示「连不上笔记服务,时间线暂时读不出来」在上,不暴露 `localhost:8081` / `fetch failed`
- 「查看详情 / 收起详情」可展开,技术细节(`message`)收进 `code` 块
- 报错文案用系统字体栈,不用手绘风(§3.5)

### 7.4 移动端降级 ✅

| 项 | 结果 |
|---|---|
| 375px 时间线 | ✅ 无横向溢出(`scrollWidth == clientWidth == 375`) |
| 375px 详情页 | ✅ 无横向溢出,Toc `display:none` |
| 卡片堆叠 | ✅ 正常堆叠,贴纸已移除不会压正文 |

### 7.5 性能预算 ✅

| 指标 | 预算 | 实测 |
|---|---|---|
| 一屏 12 张卡 DOM | < 1500 | 时间线 372 节点(20 张卡) |
| 交互延迟 | < 100ms | 未显式测,但无长任务 |

注:单 memo 首屏 JS `< 200 KB gzip` 需生产构建后测,dev 模式 JS 未压缩(1574KB 是未压缩 dev 数据,非 gzip)。

### 7.6 视觉回归截图

已存 `docs/spike-polish/`:
- `note-rich-full.png` —— 富文本验收笔记全貌(代码块/表格/宝丽来)
- `note-toc.png` —— 侧边索引
- `note-pager.png` —— 上一篇/下一篇
- `timeline-new-entry.png` —— 新建入口
- `editor-write.png` / `editor-preview.png` —— 编辑器写入/预览
- `note-sample.png` —— 本地样张
- `timeline-dark.png` / `note-dark.png` —— 深色桌面
- `timeline-375.png` / `note-375.png` —— 窄屏
- `timeline-reduced-motion.png` / `timeline-forced-colors.png` —— 可访问性
- `editor-saved.png` —— SAVED 圆章

---

## 8. 遗留问题与已知限制

1. **`--ll-table-bg` 未定义**:Table 组件的 sticky 表头用 `bg-(--ll-table-bg,var(--ll-card))` 任意值语法,回退到 `--ll-card` 可用(实测表头不透明、纸色)。若要显式对齐纸色,在 globals.css 加 `--ll-table-bg: var(--ll-paper)`。**未改**(避免动 vendored 上游组件的依赖)。

2. **详情页「排版视图 / 原文」切换未做**(BRIEF-richer 任务 C 的低优先级项):正文较长时未提供原文 Markdown 视图。收益有限,已用「常驻批注提示」覆盖详情页的发现性诉求。

3. **批注纸签在预览态的定位**:编辑器预览态选中文字后,`applyAnnot` 用 `content.indexOf(text)` 做纯文本定位 —— 若正文里同一段文本出现多次,只会替换第一处。这是「预览态无光标」的简化,已在代码注释里标注。正式用法建议在写入态选中文字(有光标,`wrapSelection` 精确包裹)。

4. **时间线摘要 HTML 残留(共享层已知问题)**:`src/lib/memos/title.ts` 的 `splitNote`(Phase 2,「不许改」)生成摘要时只剥 Markdown 标记,不剥批注的内联 HTML。渲染层已在 `timeline-card.tsx` 用 `stripHtml` 兜底(把 `<...>` 去掉),避免存储格式泄漏给用户。若后续要根治,需改共享层 `splitNote` 加一行 HTML 剥离 —— 但那属于 Phase 2 文件,按 BRIEF「不许改」未动。

5. **编辑器插图依赖先保存**:BRIEF-images F2 选了「先保存再插图」的简单方案(Memos 实测强制:`POST /api/memos` 引用未绑定附件会 400)。`upload-image.ts` 的 Server Action 上传附件并挂到已存在的 memo。附件上传走 base64(RSC 序列化),大图(>2MB)会触发 `uploadAttachment` 的分块逻辑,但 base64 膨胀会放大请求体 —— 超大图未测。

6. **verify.sh 白名单**:`../verify.sh` 的白名单仍是 Phase 2 旧清单(不含 `code-block`/`table`/`polaroid`)。这三个组件是 BRIEF-richer / BRIEF-images 任务书明确要求 vendor 的正文层信息结构组件,已按 CLAUDE.md §3.7 更新了本 worktree 的 CLAUDE.md 白名单。verify.sh 脚本本身在主仓库 `C:/Users/zlx/Documents/AIwork/qoder/`,不在本 worktree 独占范围,未改。

---

## 9. 验收对照

| BRIEF 验收项 | 结果 |
|---|---|
| `pnpm build` 通过 | ✅ |
| `pnpm lint` 通过 | ✅(0 error 0 warning) |
| PAT 未出现在 .next/static | ✅(0 命中) |
| 客户端组件不引用服务端模块 | ✅(0 命中) |
| 深色桌面纸仍浅色 | ✅(实测截图) |
| 一屏装饰 ≤3 | ✅(时间线移贴纸) |
| 错误态友好 + 可展开 | ✅ |
| 窄屏 375px 不崩不重叠 | ✅(无横向溢出) |
| 性能实测写进 FINDINGS | ✅(本文件 §7.5) |
| 截图基线 | ✅ `docs/spike-polish/` |
