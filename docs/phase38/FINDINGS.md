# Phase 38 发现与取舍:画板纸纹 + typewriter

日期:2026-12-02 · 分支 `feature/p38` · 验收端口 3043

---

## 1. 画板纸纹

### 1.1 做法(取舍 ①:纸纹只在 DOM 层,不进导出)

在 `note-canvas.tsx` 的画布容器里、`<Canvas>` 之后加一层:

```tsx
<div
  aria-hidden="true"
  data-slot="canvas-paper-texture"
  className="pointer-events-none absolute inset-0 z-(--ll-z-ink) opacity-50 mix-blend-multiply"
  style={{
    backgroundImage: "var(--ll-tex-fibre), var(--ll-tex-cloud)",
    backgroundSize: "240px 240px, 720px 720px",
    backgroundPosition: "0 0, 0 0",
    backgroundRepeat: "repeat, repeat",
  }}
/>
```

- 纹理来自 `layout.tsx` 里 `textureCssVars()` 注入 `:root` 的 vendored 变量
  (`--ll-tex-fibre` / `--ll-tex-cloud`),与全站 `.ll-paper` 的纸面同源。
- `pointer-events:none`:不拦绘制、选中、平移、文本编辑。
- `mix-blend-mode:multiply` + 50% 透明:只压暗纸面,墨线保持清晰;不会像实色蒙层那样把画糊掉。
- `z-index:var(--ll-z-ink)`(1):压在静态纸面与笔迹之上,但低于引擎自己的文字/选区浮层。

### 1.2 为什么选 ①,不选 ②(烘焙进 canvas 背景)

- `@usememos/canvas` 的 `exportPng()` 会把场景按内容 bounds + padding 重新绘制并嵌入场景;
  DOM 叠层天然不进入导出 —— **导出保持干净纸色**,分享图与保存链路零改动。
- 方案 ② 要把纹理作为 `background` 图片 `insertImage` 进场景:
  - 会改变场景内容与附件体积,每次打开/保存都多一张图要解码;
  - 编辑时纹理在笔迹下面,橡皮/框选会与它交互,容易误删;
  - 导出与屏幕一致,但代价是「画板数据里多了一张装饰图」,不属于用户内容。
- 本阶段的硬约束是「不得影响导出与绘制」,方案 ① 同时满足两条;代价是**屏幕有纸感、导出/分享图仍是纯纸色**。
  如果后续要求分享图也带纸纹,应另开任务在分享图渲染层(`src/lib/share/render.ts`)统一加,
  而不是往画板场景里塞背景图。

### 1.3 实测证据

`scripts/verify-phase38.mjs` 在画板里保存一张真实 `.canvas.png`,取回附件后分析:

| 项 | 值 |
|---|---|
| 纹理层 `pointer-events` | `none` |
| 纹理层 `mix-blend-mode` | `multiply` |
| 纹理层背景 | `url("data:image/png;base64,…")`(`--ll-tex-fibre`) |
| 画前三步合成指针事件后的墨色像素 | 0 → 343(绘制未被拦截) |
| 导出图空白纸面取样(32×32 @ 左上角) | R 248/245/238,标准差 **0 / 0 / 0** |

导出取样值正好是 `--ll-paper`(#f8f5ee),说明纸纹**没有**被烤进 PNG。
截图:`canvas-texture-full.png`、`canvas-texture-drawn.png`、`canvas-texture-closeup.png`;
与全站纸面的对照:`site-paper-closeup.png`。

---

## 2. typewriter 接入

### 2.1 Vendor 的文件

| 文件 | 说明 |
|---|---|
| `src/components/ui/typewriter.tsx` | 官方组件原样 vendor |
| `src/lib/ink/recipes/typewriter-ink.ts` | 官方 recipe(打字计划 + 手绘光标) |
| `src/hooks/use-live-motion.ts` | **任务书假设它已 vendor,实际仓库里没有**;按官方源码原样补入 |

依赖的 `ink/react`、`ink/rng`、`ink/fills`、`ink/geom`、`ink/recipes` 均已在仓库中,无需改动。

### 2.2 两处装饰位(每屏 ≤1,正文/阅读主路径 0 处)

1. **首页空态标题** —— `timeline-empty.tsx`
   - 只在「全部为空」与「空分册」时启用;搜索无命中 / 日期筛选是功能态反馈,保持静止文字,不逐字重播。
   - 例:`「go开发」还是空的` 逐字打出,结束后手绘短竖线光标继续闪。
2. **「写一张」空白卡轻提示** —— `new-note-card.tsx`
   - 宽屏(sm+)在「写一张」右侧打一行 `从今天卡住我的一件事写起…`;窄屏保留原静态闪烁竖线,不挤占空间。
   - 与空态不同屏出现(空态时列表不渲染新建卡),因此每屏仍然只有一处。

**不进正文**:详情页、编辑器预览、分享图、批注层都没有引入 typewriter。

### 2.3 中文与字体

- 官方 `typingPlan` 用 `Intl.Segmenter({ granularity: "grapheme" })` 切分,**中文逐字**、emoji 不被拆开。
- 组件根节点自带 `font-type`(拉丁手写体)。两处调用都通过 inline
  `style={{ fontFamily: "var(--font-ui-stack)" }}` 压回系统中文字体栈,符合风格宪法 §3.1
  「标题文字不手绘」。手绘感只来自光标笔迹与纸面。
- 组件自带 `sr-only` 整句 + `aria-live="polite"`,读屏不会逐字播报。

### 2.4 prefers-reduced-motion

- 官方 `motionIsOff()` 同时检查 `matchMedia("(prefers-reduced-motion: reduce)")`、
  `[data-motion="reduced"]` 与 `--ll-motion:0`;命中时直接 `setShown(final)`。
- 光标 CSS 也写了 `@media (prefers-reduced-motion:reduce){animation:none!important}`。
- 实测(`typewriter-reduced-motion.png`):整句立即显示,`animation-name: none`,`--ll-motion: 0`。

### 2.5 已知观感

官方组件 SSR 时先输出整句(避免 hydration mismatch),hydration 后清空再逐字打。
首屏会有一次「整句 → 清空 → 重新打字」的过渡;空态把 `delay` 压到 220ms、速度降到 12 字/秒,
肉眼看是「落笔」而不是闪烁。这是上游组件的既定行为,未改 vendored 代码。

---

## 3. 白名单同步(未做,需后续任务)

`CLAUDE.md §3.7` 要求新组件先改白名单;但本任务书明确「不许碰 CLAUDE.md」。
因此 `typewriter` 目前**未写入 §3.7 白名单**,需要在允许修改 CLAUDE.md 的后续任务中补一行:

```
基础件:… calendar  typewriter
```

在补上之前,代码层面已按「只 vendor、只用于装饰位、不进正文」的方式使用,不引入其他白名单外组件。

---

## 4. 验证

```bash
pnpm lint    # 0 error(5 条既有 scripts warning)
pnpm build   # 通过
BASE=http://localhost:3043 node scripts/verify-phase38.mjs
```

14 项断言全部 PASS,明细见 `docs/phase38/shots/report.json`。
截图:

- `typewriter-empty-typing.png` / `typewriter-empty-done.png`
- `typewriter-newcard-typing.png` / `typewriter-newcard-done.png`
- `typewriter-reduced-motion.png`
- `canvas-texture-full.png` / `canvas-texture-drawn.png` / `canvas-texture-closeup.png`
- `site-paper-closeup.png`(全站纸感对照)

**Dev-only 噪声**:访问 `/note/new` 时 Next 16 dev 会报
`unstable value Date.now() while prerendering`(来自 `getSession`),生产 `pnpm build` 通过,
与本阶段改动无关;验收脚本把它从「控制台无 error」断言中剔除,并原样记入 `report.json`。

---

STATUS: DONE