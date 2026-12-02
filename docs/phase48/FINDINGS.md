# Phase 48 FINDINGS —— 消除「无限闪动」

**STATUS: DONE** · 分支 `feature/p48` · dev `http://localhost:3053` · 未合并

## 1. 根因确认(主控实测,本轮复核一致)

用户报「侧栏闪」。DOM 采样证明侧栏静止,真正在闪的是**「写一张」卡里的
Typewriter 光标**:

```
[data-slot=typewriter][data-state=idle] [data-slot=typewriter-caret]{
  animation: ll-caret 1.1s steps(1) infinite
}
```

它在桌面常显,位置恰好在侧栏右侧同一行,被读成侧栏在闪。侧栏自身的问题是
**溢出滚动条**:192px 宽下 `scrollWidth 197 > 192`、`scrollHeight 327 > 321`,
横竖两条滚动条来自选中行手绘括号与分隔线 ink SVG 的 pad 外溢(不是内容撑破)。

## 2. 改动(只碰两个文件)

| 文件 | 改动 |
|---|---|
| `src/components/new-note-card.tsx` | Typewriter 传 `cursor={false}`(关掉无限闪烁光标,保留打字一次后静止的提示文字);窄屏静态竖线去掉 `animate-pulse`,保留 2px 实线。卡片不再有任何持续动画。 |
| `src/components/shelf/shelf-sidebar-v2.tsx` | 滚动区 `overflow-x-hidden overflow-y-auto` + `[scrollbar-width:none] [&::-webkit-scrollbar]:hidden`(滚动条视觉隐藏、滚动能力保留);`pe-3 pb-3` 吸收 ink SVG 的 4px pad 外溢,使 `scrollWidth/scrollHeight` **真正等于** client 尺寸;行内标题 `min-w-0 flex-1 truncate`,计数/⋯ 不再撑破行。 |

未改 `src/lib/ink/**`、`src/components/ui/**`(vendored)。

## 3. 全站无限动画清单与处置

grep 范围:`src/**/*.{ts,tsx,css}`,关键词 `animate-pulse` / `infinite` / `@keyframes` / `animation:`。

| # | 位置 | 动画 | 当前是否在首页跑 | 处置 |
|---|---|---|---|---|
| 1 | `new-note-card.tsx` Typewriter | `ll-caret 1.1s steps(1) infinite` | **是(桌面)** | ✅ 已改 `cursor={false}` |
| 2 | `new-note-card.tsx` 窄屏竖线 | `animate-pulse` | 是(≤640px) | ✅ 已改静态实线 |
| 3 | `timeline-empty.tsx` Typewriter | 同 #1 | 仅「0 篇笔记」空态 | ⏸ 未改:`timeline-*` 归 p47,且当前有笔记时不出现。**建议 p47/p49 同样传 `cursor={false}`** |
| 4 | `ui/typewriter.tsx`(vendored) | 光标闪烁默认值 `cursor="bar"` | 取决于调用方 | 组件不改;调用方按需 `cursor={false}` |
| 5 | `ui/message.tsx` CARET | `after:animate-pulse` | 否:只在 `streaming && 最后一行`;`chat-view.tsx` 从不传 `streaming` | 保留(交互语义:流式输出) |
| 6 | `ui/chart.tsx` `[data-part=pulse]` | `animate-pulse` | 否:只在 `state=loading/empty` 占位;`paper-stats.tsx` 传真实数据且无 `loading` | 保留(加载态语义) |
| 7 | `ui/skeleton.tsx` → `skeleton-ink.ts` | `steps(1,end) infinite` | 否:首页 `TimelineSkeleton` 是静态色块;`SidebarMenuSkeleton` 未使用 | 保留(加载态语义) |
| 8 | `globals.css` `ll-boil` / `ll-boil-x` | `steps(3) infinite` | 否:全仓库 0 处使用 | 保留(工具类,未启用) |
| 9 | `--animate-boil` token | `ll-boil ... infinite` | 否:无 `animate-boil` 使用 | 保留(未启用) |

**保留的一次性/交互动画**(有明确交互语义,不闪):
按钮 hover 划笔(`ll-wipe ... both`)、Tabs/Sheet/Tooltip/Popover 开合、
Checkbox 勾选绘制、Chart reveal(本页 `animate={false}`)、Polaroid 冲洗淡出。
编辑器光标是原生 `caret-color`,属输入交互,不是 CSS 无限动画。

## 4. 实测结果(`scripts/shot-phase48.mjs`,15/15 通过)

- **无限动画**:1440 / 1280 / 375 三档,`document.getAnimations()` 中
  `iterations === Infinity && playState === running` 的条目均为 **0**
  (打字结束后间隔 1.5s 两次采样)。
- **写一张卡**:`typewriter-caret` 数量 0、`.animate-pulse` 数量 0、
  `data-state=idle`;卡高 88px 不变。
- **侧栏(1440/1280)**:`clientW 192 / scrollW 192`、
  `clientH 281 / scrollH 281`;`overflow-x hidden`、`scrollbar-width none`、
  `offsetW-clientW = 0`、`offsetH-clientH = 0` —— 无横竖滚动条,无横向溢出。
- **控制台**:0 error。

截图:`docs/phase48/shots/`
- `1440-home.png` / `1280-home.png`(写一张卡静止态、侧栏无滚动条)
- `1440-sidebar.png` / `1280-sidebar.png`(侧栏局部)
- `375-home.png`(窄屏静态竖线)

## 5. 构建

- `pnpm lint`:0 error(仅 scripts 里 5 条既有 warning)
- `pnpm build`:通过

## 6. 备注

- 侧栏 Paper 外层的 `scrollWidth 197` 仍大于 192,是选中行 ink SVG pad 在
  `overflow-hidden` 的 Paper 内被裁掉的部分,不产生滚动条;真正可滚动的
  `SidebarContent` 已为 192/192。
- `scripts/cdp.mjs` 增加可选参数 `hideScrollbars`(默认 `true`,行为不变);
  本轮截图传 `false`,以便真实暴露滚动条。
