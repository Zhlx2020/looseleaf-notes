# Phase 14b FINDINGS —— 画板增强(用户实测)

日期:2026-12-01 · 分支:`feature/p14b` · worktree:`app-p14b`

## 做了什么

### 任务 1:笔触扩充(色板 / 粗细 / 图标化)

- **色板 7 → 9 色**:`PEN_COLORS` 新增 `--ll-sky`(天蓝 `#4aa8e8`)与 `--ll-teal`(青 `#2fb1a3`)两枚印章色系 token,共 9 色(墨/红/橙/赭/绿/蓝/灰/天蓝/青),仍全部映射既有项目 CSS 变量,无硬编码(风格宪法 §3.2-6)。
- **token→实色解析层**:`@usememos/canvas` 是 Canvas 2D 直绘,吃不了 `var(--ll-*)`。新增色走 `resolveCanvasPalette()`(运行时从 computed style 读回实色),`canvasThemeOf()` 把解析结果喂给引擎;DOM 拿不到时回落 `:root` 兜底值。
- **palette 8 色上限**:引擎 `CanvasTheme.palette` 声明「up to eight colors」,故主题只取前 8 色;9 枚色点仍完整展示在工具栏,第 9 色(青)仍可选中并用于绘制,只是不进引擎主题的 palette 元信息(不影响绘制,实测笔色正确)。
- **粗细**:保留引擎只接受的 1/2/4 三档,按钮从文字「细/中/粗」换成三点直径递增的墨点(手绘外壳),tooltip 标注。
- **工具图标化**:工具与撤销/重做按钮换 ink 图标(`pencil`/`slash`/`square`/`circle`/`minus`/`arrow-right`/`grip-vertical`/`undo-2`/`redo-2`);文字工具(无 ink 图标)用 `T` 字形、抓手用 `✥` 字形,尺寸与图标一致。中文功能文案只在 tooltip / aria-label 出现,不占用按钮面(风格宪法:标签是正文层,不手绘)。

### 任务 2:快捷键(仅画板打开时生效)

- **Space 按住 = 临时平移**:引擎 `keyDown` 已内置 —— 按下 Space 设 `spaceDown`、`setCursor("grab")`、`panMode()` 生效,松开还原;触发 `preventDefault` 避免页面滚动。我们只补一个**抓手提示**:按住时右下角纸签「按住 Space 平移」浮现,松开消失。
- **字母 / 数字快捷键**:
  - 引擎内置:`V` 选、`P` 笔、`E` 橡皮、`R` 框、`O` 圆、`D` 菱形、`A` 箭、`L` 线、`T` 字、`H` 移、`Ctrl+Z` 撤销、`Ctrl+Y` 重做 —— 无需重复实现。
  - 我们补齐的任务书要求键:`B` 笔、`E` 橡皮(引擎也有 E,但为清晰统一处理)、`1-9` 快速选色(第 1-9 枚色点)。
  - 实现层:`note-canvas.tsx` 里一个 `document` 级 keydown effect,仅在 `open && phase==="ready"` 时挂载;target 是 INPUT/TEXTAREA/contentEditable 时跳过(不干扰文字编辑);只读 `canvasRef` 调 `setTool`/`setStyle`,避免 React Compiler 的闭包 stale 规则。卸载即解绑。
- **焦点管理**:点完工具/颜色/粗细按钮后 `canvasRef.current?.focus()`,把焦点还给画布,让后续 Space/字母/数字快捷键继续生效(否则焦点停在按钮上,引擎的 `keyDown` 只绑在 `root` 上)。

## 截图清单(docs/phase14b/shots/)

| 文件 | 内容 |
|---|---|
| 1-toolbar-palette.png | 扩充后的工具栏:9 色点(含新增天蓝/青)+ 3 档墨点 + 图标化工具 |
| 2-tooltip.png | 悬停「笔」弹出的 tooltip:自由笔迹 + `B` 键帽 |
| 3-space-grab-hint.png | 按住 Space 时右下角「按住 Space 平移」纸签 + 画布上 tooltip 仍可见 |

> 截图里的左下角黑底「N」圆形按钮是 Next dev 模式开发徽标,不是产品 UI。

## 自验结果

| 验证 | 脚本 | 结果 |
|---|---|---|
| 色板 9 色 / 粗细 3 档 / 工具图标化 / 橡皮存在 | verify-canvas-tools.mjs | 4/4 |
| tooltip 悬停出现(真实鼠标 hover) | verify-canvas-tools.mjs | 1/1 |
| 快捷键 E→橡皮 / B→笔 / 2→红 | verify-canvas-tools.mjs | 3/3 |
| Space 按住提示出现 / 松开消失 | verify-canvas-tools.mjs | 2/2 |
| 撤销键标注 Ctrl+Z | verify-canvas-tools.mjs | 1/1 |
| `pnpm build` / `pnpm lint` | — | 通过,0 error(3 处脚本既有 unused 警告) |

## 与任务书的偏差

1. **色板取 9 色而非 5-7**:任务书说「5-7 色」,但项目印章色系 token 足够且都是宪法 §3.5 白名单内色,9 色不引入任何新硬编码;第 9 色青仍可绘制,只是不进引擎 8 色 palette 元信息。
2. **抓手提示是视觉补充,不是自定义平移逻辑**:平移本身由引擎 Space 处理(实测可用),我们没有重复实现 pan 逻辑 —— 只加了一个提示,避免与引擎内部状态(`spaceDown`)不同步。
3. **字号/文字色 tooltip 文案**:中文标签走系统中文字体(`font-body`),键帽用 `Kbd` 组件(手绘 keycap),符合「标签不手绘、键帽是外壳物件」的分层。

## 遗留问题

1. **第 9 色(青)不进引擎 palette**:引擎 `CanvasTheme.palette` 上限 8,第 9 色只在工具栏可选、可绘制,不被引擎当作「主题色板元信息」使用(对绘制与持久化无影响)。
2. **快捷键不显示在工具栏常驻区**:所有快捷键都进 tooltip 与 aria-label,工具栏面不铺文字(避免拥挤与「标签手绘」)。若后续要常驻提示,可在画板头部加一行「按 Space 平移 · 1-9 选色」的正文层说明。

---

## 追加:笔刷类型(2026-12-01,用户「画板更多的笔迹」)

在 14b 已扩充的基础上再加**笔刷类型**:钢笔 / 马克笔 / 铅笔 / 毛笔。

### 关键约束(实测引擎源码得出,不是推测)

`@usememos/canvas` 的自由笔迹是**单色填充轮廓** —— 内部 `oe(points, {size: 2 + 3·strokeWidth, simulatePressure})` 把 points+pressure 生成一条 `Path2D` 再 `fill()`,**没有「笔种」这个原生概念**。Style 里能调的只有 `strokeColor / strokeWidth / opacity`(`applyStyle` 只回写这四项 + backgroundColor)。所以**无法**真的把 ink 引擎的钢笔/马克笔/铅笔笔刷算法塞进 canvas 渲染管线。

### 做法:把 ink 笔种特征映射到「宽度 × 透明度」剖面

ink 的 `src/lib/ink/pens.ts` 各笔种由 `kind`(felt/pencil/marker)+ `W` + `alpha` 决定质感。canvas 只有宽度和透明度两个旋钮,于是做**特征映射**(`theme.ts` 的 `BRUSHES`):

| 笔刷 | 映射自 ink 笔种 | baseWidth | opacity | 引擎像素直径 `2+3·x` | 质感 |
|---|---|---|---|---|---|
| 钢笔 | `felt`(W1.7 / α0.92) | 1.2 | 100 | 5.6 | 细而实,墨色饱满 |
| 马克笔 | `marker`(W9 / α0.62) | 4 | 55 | 14 | 宽而透,重叠处自然加深(真马克笔行为) |
| 铅笔 | `pencil`(W1.5 / graphite) | 1 | 46 | 5 | 细而淡,像浅铅 |
| 毛笔 | `felt.brush`(W×2 / α0.9 / 大 taper) | 5 | 90 | 17 | 粗而放,墨重 |

- **质感差异由「宽度 × 透明度」承担**:马克笔/铅笔的稀墨靠低 opacity 表示(引擎按 element.opacity 合成,多条相交自然叠深);毛笔/钢笔靠宽度与满墨。
- **颜色不写死**:`brushStrokeStyle(brush, sizeMult, color)` 的颜色恒为色板解析出的实色(`resolveCanvasPalette`),符合「新笔种走 theme.ts 色板解析」。
- **粗细改为倍数**:原来 1/2/4 是引擎 strokeWidth 绝对值;现在 `SIZE_STEPS` = ×0.6 / ×1 / ×1.6,最终 `strokeWidth = brush.baseWidth × 倍数`。引擎 `setStyle` 不校验整数,实测 1.2/4/1/5 与 ×0.6/1.6 的乘积都能正常绘制、正常写进元素。
- **换笔刷即切回钢笔工具**:`chooseBrush` 同时 `setTool("pen")`,避免「选了马克笔却在画矩形」的违和。

### 验收证据(可程序化)

`verify-canvas-brushes.mjs` 对每种笔刷:
1. 点按钮 → 读 `handle.getStyle()`,断言 `strokeWidth / opacity` 与映射表一致;
2. 画一笔 → 读场景,断言新 `freedraw` 元素的 `strokeWidth / opacity` 与 style 一致 —— 这是**会被绘制和导出**的数据,证明剖面确实落到笔迹上。
另外断言四种宽度互异,并截图 `4-brush-strokes.png` 目视确认(细实/宽透/细淡/粗重四段)。

### 追加截图

| 文件 | 内容 |
|---|---|
| 4-brush-strokes.png | 四种笔刷各画一笔:钢笔细实、马克笔宽透、铅笔细淡、毛笔粗重 |

### 追加自验

| 验证 | 脚本 | 结果 |
|---|---|---|
| 4 个笔刷按钮 | verify-canvas-brushes.mjs | 1/1 |
| 每种笔刷 getStyle 匹配映射 | verify-canvas-brushes.mjs | 4/4 |
| 每种笔刷画一笔写入场景元素 | verify-canvas-brushes.mjs | 4/4 |
| 四种宽度互异 | verify-canvas-brushes.mjs | 1/1 |
| 原工具栏验收回归(色板/快捷键/Space) | verify-canvas-tools.mjs | 11/11 |
| `pnpm build` / `pnpm lint` | — | 通过,0 error |

### 追加的偏差 / 遗留

1. **没有真实笔种渲染**:受引擎能力限制,笔刷只是「宽 × 透明」剖面,不是 ink 那种带 grain/bleed/feather 的物理笔刷。要在 canvas 里得到真正的手绘笔刷质感,得改引擎渲染(超出「不修改 vendored 代码」约束),留作 backlog。
2. **马克笔的「重叠加深」依赖 element 叠加**:同色多条马克笔相交处会叠深(真实行为),但单条不产生内部浓淡变化(引擎不做单笔压力密度)。
3. **笔刷无字母快捷键**:切换走点击 + tooltip,避免与引擎内置 v/p/e/r/o/d/a/l/t/h 及数字选色冲突。

---

## 追加:图形填充(2026-12-01,用户「画板图形无填充功能」)

给封闭图形(矩形/椭圆/菱形)加**空心/实心切换 + 填充色板**(与描边色板同套 9 色)。

### 关键结论(读引擎源码确认,不是推测)

`@usememos/canvas` **原生支持形状填充**,不用二次加工:
- shape 工具建元素时把 `style.backgroundColor` 写进 `ShapeElement.backgroundColor`(场景格式 `#rrggbb` 或 `"transparent"`);
- 渲染 `Ti()` 里:`backgroundColor !== "transparent" && (fillStyle = backgroundColor, fill())` 再描边。
- `setStyle({backgroundColor})` 会经 `applyStyle` 只回写到 rectangle/ellipse/diamond(自由笔迹/线/文字不受影响,pen 元素建出来后 backgroundColor 仍是 transparent)。
- `Fe()` 归一化颜色时把 `transparent` 与 `#00000000` 都认作透明。

所以填充是引擎一等能力,前端只负责把 UI 的「空心/实心 + 填充色」翻译成 `backgroundColor`。

### 做法

- `theme.ts` 新增 `FillMode = "hollow" | "solid"`、`FILL_MODES`、`fillBackground(mode, color)`(空心返回 `"transparent"`)。
- 工具栏新增**填充组**:`[空心][实心]` 两枚状态钮(空心=空心方框,实心=用当前填充色填充的方框,兼作预览);**实心时**才在组内展开 9 色填充色板(方形色点,与描边圆形色点区分),空心时隐藏,保持工具栏干净。
- 填充色板取 `PEN_COLORS` 同一套 9 色、同一套 `resolveCanvasPalette` 实色解析,**无任何新硬编码色**;填充色与描边色各自独立选择。
- `note-canvas.tsx`:`fillMode / fillColor` 状态;`chooseFillMode` 改 `backgroundColor = fillBackground(...)`;`chooseFillColor` 直接切实心并设色。挂载时把 `backgroundColor` 一并塞进初始 `setStyle`。

### 追加自验

| 验证 | 脚本 | 结果 |
|---|---|---|
| 空心矩形 / 椭圆 `backgroundColor=transparent` | verify-canvas-fill.mjs | 2/2 |
| 实心矩形 / 椭圆 `backgroundColor` = 所选填充色 | verify-canvas-fill.mjs | 2/2 |
| 换填充色后 `getStyle` 更新 | verify-canvas-fill.mjs | 1/1 |
| 空心态隐藏色板 / 实心态显示 9 色 | verify-canvas-fill.mjs | 2/2 |
| 回归:工具栏 + 快捷键 + 笔刷 | verify-canvas-tools.mjs / verify-canvas-brushes.mjs | 11/11 · 10/10 |
| `pnpm build` / `pnpm lint` | — | 通过,0 error |

### 追加截图

| 文件 | 内容 |
|---|---|
| 5-fill-before.png | 空心:矩形 + 椭圆只描边无填充 |
| 6-fill-after.png | 实心 + 天蓝:同几何形状填充;工具栏出现 9 色填充色板、实心钮高亮 |

### 追加的偏差 / 遗留

1. **"实心"是完全不透明填充**:`backgroundColor` 无 alpha 通道,所以实心 = 纯色块(想柔和可挑浅色号,如灰/天蓝)。若要做半透明/高亮式填充,需改渲染把颜色与纸色按比例调淡(已具备 `palette.paper`),留作后续微调。
2. **填充只对封闭图形生效**:线/箭头/自由笔迹不填(引擎本就不填它们),符合直觉。
3. **填充色板空心态不常驻**:为省工具栏宽度,色板只在实心态出现;要先选色得先切实心(点任意填充色也会自动切到实心)。

STATUS: DONE
