# Phase 41 FINDINGS —— 笔记内嵌对话(官方 message 组件)

日期:2026-12-02 · 分支:`feature/p41` · worktree:`app-p41` · dev:`http://localhost:3046`

## 做了什么

### 1. 语法:chat 围栏,零 HTML

````markdown
```chat
我: 今天试了新的控制台。
Ta: 效果如何？
```
````

- 每行 `说话人: 内容`;ASCII `:` 与全角 `：` 都认,冒号后空格可有可无。
- 「我」→ `Message align="end"`(靠右),其余 → `align="start"`(靠左)。
- 缺冒号的行 → 整行文字气泡(虚线纸片,无头像/名字);空行与「我:」这种
  还没写内容的骨架行直接跳过,编辑时的实时预览不会冒出一堆空壳。
- `https://…` 这类行不会被误判成「说话人 https」,按普通行降级。
- 内容以纯文本渲染(React 转义),**没有 HTML 注入面**,存储就是 Memos 里的一段
  普通围栏代码块 —— 任何 Markdown 客户端都能原样保存与回读。

### 2. 官方组件接入

| 文件 | 来源 | 说明 |
|---|---|---|
| `src/components/ui/message.tsx` | Looseleaf registry `message` | vendor 原文,未改 |
| `src/lib/chat-align.ts` | Looseleaf registry `chat-align` | vendor 原文,未改 |
| `src/components/annotation/chat-view.tsx` | 新建 | 解析 + 组装 Message 行 |

`message-scroller` 没接(静态笔记不需要自动滚动);`MessageText` 的
`streaming` 默认关。

**气泡外观**:官方 `Bubble` 依赖未 vendor 的 `bubble-ink` recipe 与 `paper`,
且本期文件所有权只允许 `message` + `chat-align`,所以气泡本身用普通 DOM +
token 拼(`bg-sticky-yellow/85` 我 / `bg-slip` 对方 / 虚线 `slip` 降级),
行布局仍是官方 `Message` / `MessageAvatar` / `MessageContent` / `MessageHeader` /
`MessageText`。

**头像**:不引外链图片,用说话人首字纸贴 —— 圆角不规则的圆形章(纯 CSS/token),
按名字 hash 确定性微旋转,刷新不跳。

**正文层纪律**:`MessageText` 显式 `jitter={false}`。官方的逐词抖动是手绘效果,
中文整句会被 `split(/\s+/)` 当成一个词整体位移,既不好看也违反
「正文不抖动」(CLAUDE.md §3.2 / §3.3)。头部的 `font-hand` 同样覆盖成
`font-body`,消息文字继承系统中文字体栈(实测 computed `font-family` 是
`LXGW WenKai, …`,不是 Kevin Sans)。

### 3. 渲染接入

`src/components/annotation/render-extra.tsx` 的 `CodeBlockPre` 里识别
`language === "chat"`,交给 `<ChatView>`;其余围栏仍走官方 `CodeBlock`。
详情页与编辑器实时预览/阅读 tab 都用同一个 `NoteContent`,所以三处渲染一致。

### 4. 编辑器

工具栏「代码块 / 表格」组新增「对话」按钮
(`src/components/note/editor.tsx`),调用
`insertChatBlock`(`src/lib/markdown-tools.ts`):

- 无选区:插入
  chat 围栏 + 4 行骨架(我 / Ta 各两行)+ 闭合围栏,光标落在第一行
  「我: 」之后,可以直接开写;
- 有选区:把选区当对话正文包起来,光标落在正文末尾;
- 前后按代码块同样的规则各留一个空行;
- 仍走编辑器的 `applyEdit` + `execCommand("insertText")`,原生撤销栈保留。

没有把 `chat` 塞进「代码块」语言选择:那是「代码块用什么语言高亮」的入口,
放 `chat` 会让用户以为它仍是代码;专用按钮更符合零 HTML 的操作模型。

### 5. 时间线标题 / 摘要

`src/lib/memos/title.ts`:

- `splitNote` 先过一遍 `headLines`:普通代码围栏行为不变(Phase 6 定版:
  代码块首行可以当标题);chat 围栏的正文剥掉「说话人:」前缀、
  丢掉空消息行,所以时间线不会出现 `我: …`,更不会出现围栏符号。
- 纯对话笔记的标题因此取自首条消息(实测「只有一段对话的纸,标题应该自己长出来。」),
  摘要取后续消息。
- `stripTitleLine` 补了一个边界:首个非空行就是 chat 围栏时保留整块,
  否则详情页会把开围栏当标题剥掉,对话退化成普通段落。

## 验证

`node scripts/shot-phase41.mjs`(BASE=3046)18/18 全过:

- 时间线:3 条演示笔记,无 ```、无 `chat` 字样、无「我:」前缀;
- 详情页:4 行 Message、对齐 `end/start/end/start`、说话人 `我/Ta/我/Ta`、
  无 jitter span、无 `pre`/code-block、字体为系统中文字体栈;
- 降级:缺冒号行渲染成 1 个虚线普通气泡,空消息行被跳过;
- 编辑器:工具按钮插入 4 行骨架、光标落点正确、实时预览渲染 2 行;
- 375 窄屏:无横向溢出,气泡 ≤ 对话块 80%。

`pnpm build` ✅ · `pnpm lint` ✅(仅脚本里 5 条既有 unused-var warning)。

> dev 下 `/note/[uid]` 与 `/note/new` 控制台会出现
> `getSession` 的 `Date.now()` 预渲染告警 —— 这是既有代码(`src/lib/auth/session.ts`)
> 在 dev 的提示,与本期无关,`pnpm build` 正常通过。交付截图前注入了
> `nextjs-portal{display:none}` 隐藏 dev 角标,没有改产品代码。

## 截图(`docs/phase41/shots/`)

| 文件 | 内容 |
|---|---|
| `1-timeline.png` | 搜索 `p41demo` 的时间线:纯对话笔记标题/摘要无语法泄露 |
| `2-detail.png` | 详情页完整纸面与 4 行对话 |
| `2b-chat-closeup.png` | 对话块 2x 局部 |
| `3-editor-skeleton.png` | 工具栏「对话」插入骨架 |
| `4-editor-preview.png` | 骨架里写两行后的实时预览 |
| `5-narrow-375.png` | 375px 窄屏 |

演示数据:`node scripts/seed-phase41.mjs`(写入
`scripts/seed-phase41-ids.json`);三条笔记 id 依次为
`bK75bXE2AYFxPM35faXv9q` / `BRmu37Xz5tfbaC2uFxZ8yZ` / `XWNiSALcmZtG7PkdJUSGtU`。
截图脚本会在编辑器里触发自动保存,产生一条不带 `p41demo` 标签的临时笔记,
验收后已删除。

## 需要 owner 处理的一件事(白名单)

按任务书「不许碰 CLAUDE.md」,本期**没有**修改 CLAUDE.md §3.7。
但 `message` 现在是 vendored 且被使用的组件,需要在白名单里补一行:

```
外壳层:… / 对话层:message
```

建议理由:它是「笔记里的一段对话」的行布局,属于正文层信息结构;手绘感来自
纸色气泡与首字纸贴,消息文字本身仍走系统字体、不抖动。在补白名单之前,
请把本文件当作这次例外的记录。

## 已知边界

- 消息内容按纯文本展示,不解析行内 Markdown(`**粗体**` 会原样显示)。这是
  有意的:对话行不是正文段落,避免把代码/链接语法带进气泡。
- 说话人名字最长 24 字符且不含空白;带空格的名字会退化成普通文字气泡。
- 没有时间戳、输入框、自动滚动、流式光标 —— `message-scroller` 与
  `prompt-input` 都不在本期范围。
- 连续同一个说话人时,名字与头像只出一次(聊天记录式成组);交替对话时每行
  都会出头像。

STATUS: DONE