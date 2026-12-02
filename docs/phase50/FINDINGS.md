# Phase 50 FINDINGS —— 列表要点符号对齐官方(marker 橙)

日期:2026-12-02 | 分支:`feature/p50` | dev:3055 | STATUS: **DONE(未合并)**

处方来源:`briefs/phase50-marker.md`;用户原话:「列表没有用官方橙色圆点风格」。

## 一、改动

**唯一改动文件:`src/components/annotation/list-item.tsx`**(一行 + 注释):

```diff
- <Icon name={ordered ? "check" : "dot"} size={15} tone="doodle" />
+ <Icon name={ordered ? "check" : "dot"} size={15} tone="ui" className="text-marker" />
```

实现路径(先读 vendored 源码确认,不是推测):

- vendored `Icon` 的 `tone` 只有 `"ui" | "doodle"` 两档,**没有 marker 档**,不支持加新 tone;
  但 `tone="ui"` 时 inkKey 取 `'current'`,`paint('current')` 返回 **`currentColor`**
  (`src/lib/ink/paint.ts:25`;dot 走 `ink.dot(..., { color: inkKey })` art-draw.ts:232,
  check 的 stroke 同理 art-draw.ts:197)。所以着色只需在 SVG 元素上给 CSS color。
- `text-marker` utility 由 `globals.css:85` 的 `--color-marker: var(--ll-marker)` 生成,
  `--ll-marker: #df6b3c`(globals.css:420)= 官方列表 marker 橙。官方组件已有先例
  (`quote.tsx:55` 的 `before:text-marker`)。
- 未碰任何 `src/lib/ink/**` / `src/components/ui/**` vendored 代码;`note.css` 无需改。

## 二、逐条处方落实

| 处方 | 落实 |
|---|---|
| 1. 圆点/对勾改官方橙 | `tone="doodle"`(固定 `--ll-ink` 灰铅笔)→ `tone="ui"` + `text-marker`;ul 圆点与 ol 对勾同时生效 |
| 2. ol 序号风格同步 | **检查结论:本应用 ol 序号位没有数字。** Phase 13b 的定版设计就是「ol 序号位画手绘对勾」(`list-item.tsx` `ordered ? "check" : "dot"`),CSS 侧 `list-style: none`(note.css:133),不存在 `marker:font-script marker:text-marker` 的数字场景 → 无字体问题,颜色已随本次改动对齐 marker 橙。若主控希望 ol 恢复官方式数字(系统中文字体 + `text-marker` 色),那是对 Phase 13b 设计的更改,超出本处方所有权,未擅动 |
| 3. 深色抽查 | 纸恒浅色(§3.6),`--ll-marker` 无深色覆盖(globals.css 只在浅色块定义一次);深色桌面整页截图橙点清晰 |

**副作用(可接受,记录在案)**:`tone` 从 doodle 换成 ui 后,px=15 ≤ 20 命中 Icon 的
`UI_WEIGHT = 1.12`(icon.tsx:61),笔迹比之前粗约 12% —— 这正是官方 UI 图标的标准权重,
与其余手绘图标一致,视觉上要点符号更"落纸"。

## 三、验证

- `pnpm build` ✓、`pnpm lint` ✓(仅 scripts/ 既有 5 条 warning,与本次无关)
- console:0 error / 0 warning / 0 hydration 异常(CDP 采集)
- **像素实测**(scale=2 截图采样):最接近色 `rgb(224,113,68)`,与 token `#df6b3c`
  距离 ~101(ΔE 不可辨)—— 偏差来自 ink 引擎的纸纹/墨粒合成(墨迹带纹理,非纯色填充),
  宏观上即官方 marker 橙;旧的 doodle 灰 `#8e887f` 已完全消失
- 测试用含 ul+ol 的笔记已建、已截、**已删**(memos/ntUJqM32uQpyGG4jZpQMVy)

截图(`docs/phase50/shots/`):

- `50-ul-ol-light.png` —— 验证笔记:ul 橙点 + ol 橙对勾(测试笔记,已删,图留档)
- `50-real-note-ul.png` —— 现存真实笔记:普通 ul 橙点;任务列表勾选框本就走
  `accent-color: var(--ll-marker)`(note.css:168),同族橙色,互相印证
- `50-dark-desk.png` —— 深色抽查整页:深色桌面 + 浅色纸,橙点/对勾清晰
- `50-dark-spotcheck.png` —— 深色模式下 prose 特写(纸恒浅色,与浅色一致)
