# Phase 16 —— 首页域:写一张恢复 + 滚轮卡死复现

日期:2026-12-01 · 分支:`feature/p16` · worktree:`app-p16` · dev:3021 · 不合并

---

## 一、「写一张」恢复第二轮会议定版的空白卡形态

### 实测现状(与任务书描述有出入)

任务书说「p13a 去重时删了列表区空白卡,只剩顶栏铅笔字+红线的朴素版」。实测 HEAD
(`5b6a20e`)不是这样:

- `timeline-list.tsx` **仍渲染** `NewNoteCard`(列表第一条);
- 顶栏在 p13a `b2ddf7f` 里已经删掉了「写一张」按钮,全站只有这一处新建入口。

真正的问题是**卡面形态**:`py-5` + 24px 图标只撑出 **70.6px**,一张宽 760px、高 70px
的横条,加上索引卡的红线,看起来就是「一条带红线的工具条」,而不是定版说的
「这一沓的下一张」。这就是「不如之前的按钮」的观感来源。

### 修法

`src/components/new-note-card.tsx`:

| 项 | 修前 | 修后 |
|---|---|---|
| 高度 | 70.6px(内容撑出) | **88px**(`h-[88px]`) |
| 垂直对齐 | `flex items-center`(70px 里显得局促) | 88px 卡面内居中 |
| 内边距 | 20×24 | 20×24(不变) |
| 铅笔 | 24px 手绘 `Icon` | 不变 |
| 「写一张」 | 18px / 600 | 不变 |
| N 徽标 | 自拼 `rounded-sm border` 方框 | **`Kbd` 手绘键帽**(与顶栏 Ctrl K 同款) |

### 去重决策(二选一:FINDINGS 记录)

**顶栏不再加第二个新建入口,保持全站单一主入口。** 理由:

1. 任务书的去重原则优先于「二选一」;CSS 实现再漂亮,两个入口仍然违反单一主入口;
2. 空白卡在任何有笔记的视图都在列表第一条(第一页),空分册/空搜索的空态另有
   「写下第一张」按钮兜底,不存在「找不到入口」;
3. 顶栏右侧已有搜索框 + 键帽,Ctrl K 与 N 两个键帽并排会稀释快捷键提示。

实测:全页 `a[href^="/note/new"]` 恰 1 个;`input[type="search"]` 恰 1 个 ——
搜索去重没有回退。

### 空态光标

空分册空态(`?view=<0 条分册>`)仍为官方 `Empty` + 吉祥物 + 标题旁
`animate-pulse` 竖线,「光标已在闪」的语义保留(见截图 3)。

---

## 二、滚轮偶发卡死:CDP 活体复现与根因

### 复现方法

`scripts/verify-p16.mjs`(无头 Chrome 1280×900,CDP `Input.dispatchMouseEvent`
`mouseWheel`)在三个坐标各派发同一条滚轮序列,量 `window.scrollY`:

- 悬停写一张卡中心
- 悬停第一条笔记卡正文
- 悬停桌面空白 / 顶栏 / 打开的 `⋯` 菜单

每轮先把 `window.scrollTo(0,0)` 与内层 viewport `scrollTop=0` 复位,单格 deltaY=120
(鼠标滚轮一格),三格间隔 80ms。

### 数据(修前 / 修后)

| 场景 | 派发 | 期望 dy | 修前 dy | 修后 dy |
|---|---|---|---|---|
| 悬停卡片,单格 | 1×120 | 120 | **0** | **120** |
| 悬停卡片,三格 | 3×120 | 360 | **240** | **360** |
| 悬停笔记卡,单格 | 1×120 | 120 | **0** | **120** |
| 悬停卡片,触控板 | 40×3 | 120 | **114** | **120** |
| 悬停桌面 / 顶栏 / 菜单 | 多格 | 全量 | 全量 | 全量 |

**「偶尔划不动」的直接来源:第一格滚轮被吃掉。** 悬停卡片时单格 120px 的滚动,
页面 `scrollY` 增量为 0;再滚一格才开始动。用鼠标滚轮一格一格滚的用户会明确感到
「卡住」;触控板小 delta 只丢 6px,所以更不容易察觉 —— 这就是「偶尔」。

### 根因

时间线列表外包了一层 Radix `ScrollArea`(`timeline-list.tsx`),它的
`h-full` 落在高度由内容撑开的父级上,viewport 实际高度 = 内容高度:

```
viewport clientHeight 2127 / scrollHeight 2131  → 只有 4px 可滚
inline style: overflow: hidden scroll
```

滚轮一旦命中这个嵌套滚动容器,Chromium 把**整个一格 delta** 交给它滚动;它只有
4px 行程,滚动位置钳在 4px 后,同一格剩余 delta **不会**在同一个 event 里继续
链到文档,于是第一格被完全吞掉。之后格子从内层边界起链,才回到文档滚动。

这与 sticky 顶栏、`⋯` 菜单 portal、Paper 内部结构、smooth-scroll 都无关 ——
这三处单独派发滚轮均全额生效(数据见上表最后一行)。

### 修法

`src/app/globals.css`(作用域限定时间线桌面):

```css
.ll-timeline-desk [data-slot="scroll-area-viewport"] {
  overflow: visible !important;
}
```

- 列表本来就该由**文档**滚动(左侧纸签栏的 sticky 依赖它),内层 ScrollArea 是
  历史遗留的多余嵌套滚动容器;关掉它的滚动后,滚轮直接落到文档。
- 内层 inline style 是 `overflow: hidden scroll`,普通声明盖不住,必须 `!important`。
- **为什么不直接删 `timeline-list.tsx` 里的 ScrollArea**:本阶段文件所有权不含该文件。
  后续若能改它,更彻底的做法是去掉这层包装(或给它一个真正受限的高度),再删掉这条
  CSS。已在此记录,留给后续域。

验证脚本用「注入一条 `overflow: hidden scroll !important` 覆盖」把修前状态复现出来,
同一会话里得到 0 / 240 的旧数据,再移除覆盖恢复 120 / 360 —— 因果闭环,不是仅凭
代码推断。

---

## 三、验证

`scripts/verify-p16.mjs`(CDP 真浏览器,`P16_BASE=http://localhost:3021`):
**16/16 通过**,控制台 0 error。

覆盖:唯一新建入口、88px、20×24、手绘铅笔、18px/600、`Kbd` N、顶栏无第二入口、
搜索框唯一;悬停卡/笔记卡单格与三格全额滚动;修前状态复现(dy=0 / 240);移除复现
样式后恢复;空态光标仍在闪。

`pnpm build` 通过(Next 16.4.6 Turbopack,11/11 静态页);`pnpm lint` 通过
(0 error,仅 3 个既有 verify-pager / phase8 的 unused-vars warning,与本次无关)。

---

## 四、截图(`docs/phase16/shots/`)

| 文件 | 内容 |
|---|---|
| `0-before-write-card.png` | 修前:70.6px 的「写一张」横条,像带红线的工具条 |
| `1-home-new-card.png` | 修后首页:88px 空白卡 + 手绘铅笔 + 写一张 + N 键帽 |
| `2-write-card-close.png` | 空白卡特写(88px、20×24、红线下沿) |
| `3-empty-cursor.png` | 空分册空态:标题旁光标仍在闪 |

---

## 五、文件清单

**修改**

- `src/components/new-note-card.tsx` —— 88px 卡面、`Kbd` N 徽标
- `src/app/globals.css` —— 时间线 ScrollArea viewport 关滚动(滚轮修复)

**新增**

- `scripts/verify-p16.mjs` —— CDP 验收脚本(16 项)
- `docs/phase16/FINDINGS.md`、`docs/phase16/shots/*.png`

**没碰**:`timeline-list.tsx`、编辑器、渲染管线、note 页、layout、`src/lib/ink/**`、
`src/components/ui/**`(vendored)。worktree 内的 `.env.local` 为本地运行所需,
已被 gitignore,未提交。

STATUS: DONE
