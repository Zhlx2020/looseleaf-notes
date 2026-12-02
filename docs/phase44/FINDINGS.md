# Phase 44 FINDINGS —— 对话改用官方 bubble

日期:2026-12-02 · 分支:`feature/p44` · worktree:`app-p44` · dev:`http://localhost:3049`

## 问题

p41 的 ```chat 渲染只接了官方 `message` 骨架,**气泡本体是自定义 Tailwind**
(`bg-sticky-yellow/85`、`rounded-[14px_14px_14px_5px]`、虚线降级),与官方
`Bubble`(手绘毛毡笔描边 + 固体填充 + 发送侧手绘尾巴)不是一回事。

## 做了什么

### 1. vendor 官方 bubble(registry `bubble.json`)

来源:`raw.githubusercontent.com/kevintngo/looseleaf/main/public/r/bubble.json`
(经代理 `127.0.0.1:10808` 拉取),用仓库既有的
`scripts/vendor-phase33-calendar.mjs` 原样落盘,未改一字:

| 文件 | 来源 | 说明 |
|---|---|---|
| `src/components/ui/bubble.tsx` | registry item 的 `src/components/ui/bubble.tsx` | `BubbleGroup` / `Bubble` / `BubbleContent` / `BubbleReactions` |
| `src/lib/ink/recipes/bubble-ink.ts` | registry item 的 `src/lib/ink/recipes/bubble-ink.ts` | `bubbleRecipe`(云朵描边/填充/尾巴)+ `bubbleReactionsRecipe` |

registry 声明的依赖 `class-variance-authority`、`radix-ui` 与
`paper` / `chat-align` / `ink` / theme 均已在本仓库,无需新增依赖。

### 2. 重写 `chat-view.tsx`:官方组合,零自定义气泡外观

```
MessageGroup
└─ Message align={isMe ? "end" : "start"}
   ├─ MessageAvatar        (首字纸贴,连续同一人只出一次)
   └─ MessageContent
      ├─ MessageHeader     (说话人名,连续同一人只出一次)
      └─ Bubble variant=… shape="cloud" tail=… 
         └─ BubbleContent
            └─ MessageText  (jitter=false)
```

| 场景 | 官方 props |
|---|---|
| 「我」 | `variant="default"`(官方发送色:ink-you 蓝填充 + 墨色毛毡描边)+ 发送侧尾巴 |
| 对方 | `variant="muted"`(paper-shade 灰,官方 `muted`) |
| 缺冒号降级行 | `variant="outline"` + `tail={false}`(没有说话对象可指) |

气泡的填充、描边、尾巴、悬停/焦点层全部由 `bubble-ink` recipe 运行时绘制,
`Bubble` / `BubbleContent` 上不再挂任何 `bg-*` / `border-*` / `rounded-*`
(实测 computed `background-color: rgba(0,0,0,0)`、`border-width: 0px`)。

**关于 `pen="you"`(任务书括号里的写法)**:官方 `BubbleContent` 在
`pen === "you"` 时会给文字加 `font-script text-[1.35rem] text-ink-you` ——
这是「用蓝墨手写」的文字口吻,不是蓝色填充的来源;蓝色填充来自
`variant="default"`(`fillOf` → `ink-you`)。两者同时用会让**蓝字印在蓝底上**。
registry `usage` 示例也是只用 `variant="default" align="end"`、不传 `pen`。
本期按官方示例执行,未传 `pen`,即「官方发送色」由 variant 承担。

**关于 `shape` 在 cloud/sticky 交替(任务书里的「可」)**:本期固定
`shape="cloud"`,没有做 sticky 交替。原因:官方 `bubble.tsx` 里 `shape !== "cloud"`
时不走 ink recipe,而是换成 `Paper` + `STICKY_STOCK`/`NOTE_STOCK` ——
`default` 会变成**橙色便利贴**、`muted` 会变成**蓝色便利贴**,
同时失去蓝色填充与尾巴,和「我=蓝、对方=灰」的硬要求直接冲突。
云朵形 + 尾巴是官方 message 文档的唯一形态,也是这次验收的对比基准,
所以保留 cloud;每颗气泡的描边/尾巴形状仍由各自 seed 决定,不会雷同。

### 3. 中文正文纪律(不变)

- `BubbleContent` 自带 `font-hand`、`MessageHeader` 自带 `font-hand` —— 都是
  拉丁手写体,中文会 fallback 割裂。统一 `className="font-body …"` 覆盖为
  系统中文字体栈(`text-[15px] leading-[1.7]`,满足行高 ≥1.7)。
  实测 computed `font-family` 是 `"LXGW WenKai", …`,不是 Kevin Sans。
- `MessageText` 显式 `jitter={false}`:正文层不抖动(§3.2 / §3.3)。
- 气泡是外壳/物件层的手绘;文字是正文层。两者分工未变。

### 4. p41 行为全部保留

- 语法不变:每行 `说话人: 内容`(ASCII/全角冒号),「我」靠右,空行与空消息跳过,
  URL 行不误判;内容仍按纯文本渲染(React 转义,无 HTML 注入面)。
- 时间线标题/摘要不泄露围栏与「我:」前缀(`src/lib/memos/title.ts` 未动)。
- 工具栏「对话」按钮、插入骨架、实时预览均未动。
- 种子:仍由 `render-extra.tsx` 传入 `chat:${hashOf(codeText)}`,每行再拼
  index —— 刷新后同一颗气泡的描边形状不变。
- `reduced-motion`:`BubbleContent` 的 `useInk` 固定 `still: true`,墨迹不播
  动画;墨迹组件本身已尊重 provider 的 `data-motion=reduced`。

## 验证

`node scripts/shot-phase44.mjs`(BASE=3049)**22/22 全过**,关键断言:

- 4 行 Message,对齐 `end/start/end/start`;
- 气泡 variant 序列 `default/muted/default/muted`,全部 `shape="cloud"`;
- 每颗气泡都有 `data-ink-host` + `svg[data-ink]` + `[data-part="tail"]`;
- 气泡无 CSS 填充/描边/圆角残留(填充由 ink 画);
- 无 jitter span、无代码块、字体为系统中文字体栈;
- 我/对方文字颜色不同(蓝底 `rgb(248,245,238)` vs 灰底墨色);
- 降级行 `variant="outline"`、`data-tail="false"`;
- 编辑器骨架插入与光标落点、实时预览渲染官方气泡;
- 375 宽无横向溢出,气泡宽度 `[204,101,204,204] / block 295` ≤ 80%;
- console `errors: []`、`hydration: []`。

`pnpm build` ✅ · `pnpm lint` ✅(仅脚本里 5 条既有 unused-var warning)。

> 截图脚本里 `Page.captureScreenshot` **不能用 `captureBeyondViewport: true`**
> 截对话块:会让墨迹 SVG 的填充与文字错位(第一版 `2b` 就截成了那样,
> DOM 实测几何完全正确)。改为滚进视口后视口内 clip 截图。

## 截图(`docs/phase44/shots/`)

| 文件 | 内容 |
|---|---|
| `1-timeline.png` | 搜索 `p44demo` 的时间线:标题/摘要无语法泄露 |
| `2-detail.png` | 详情页完整纸面:4 颗官方气泡,我/对方对比 |
| `2b-chat-closeup.png` | 对话块 2x 局部:毛毡描边、填充、尾巴、对齐 |
| `3-editor-preview.png` | 编辑器插入骨架后的实时预览(同样是官方气泡) |
| `4-narrow-375.png` | 375px:气泡换行、≤80% 宽、尾巴不溢出 |
| `5-reference-official-usage.png` | **对比基准**:registry `bubble.json` 的 `usage` 示例原样渲染 |

> `5-reference` 用一个临时页 `/bubble-ref`(官方 usage 原文)在本机同栈渲染后
> 截图,页面已在提交前删除;因此该图无法由脚本复现,仅作本次视觉对比留档。
> 我们的气泡与参考同构:同一组件、同一 variant 映射、同一种云朵描边与尾巴,
> 差异只在文字字体(中文正文层,刻意不手写)与内容。

演示数据:`node scripts/seed-phase44.mjs`(写入 `scripts/seed-phase44-ids.json`)
三条笔记 id 依次为 `WhANzkheiKCivkdvJ7dPoz` / `cTHT3JhisQR5K4UrxiZ7pw` /
`SZzw3Kp34KVPTSq7fc45xF`。截图脚本会在编辑器里写入测试内容;`/note/new` 的
自动保存只在已有稿件上触发,验收后查过 Memos 列表,没有留下不带 `p44demo`
标签的临时笔记。

## 需要 owner 处理的一件事(白名单)

按任务书「不许碰其他一切」,本期**没有**改 `CLAUDE.md` §3.7。`bubble` 现在是
vendored 且被使用的组件,需要补一行:

```
外壳层:… / 对话层:message bubble
```

理由:`bubble` 是对话里的「气泡物件」,手绘感(毛毡描边、固体填充、尾巴)全部
来自组件自带的 ink recipe;文字仍是正文层字体栈、不抖动。p41 的 FINDINGS 里
「气泡用普通 DOM 拼」的记载自此作废,以本文件为准。

## 已知边界

- 未使用 `shape="note"` / `"sticky"`(理由见上);`BubbleGroup`、`BubbleReactions`
  也未接 —— 笔记里的静态对话不需要分组吸尾与表情响应。
- 消息内容仍是纯文本,不解析行内 Markdown(沿用 p41)。
- 边框/填充色未做任何自定义 token 覆盖;若将来要换配色,应改 theme 变量而不是
  在 `chat-view` 里叠 class。

STATUS: DONE