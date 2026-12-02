# Phase 32 —— 多行圈注逐行渲染:实测结论

> **STATUS: DONE**
> 日期:2026-12-01 · 分支 `feature/p32` · 基于 `feature/p30`
> 验收笔记:`memos/8UZM7TD6RBBoDGTH5XEYod`(`/note/8UZM7TD6RBBoDGTH5XEYod`)
> 截图:`docs/phase32/shots/`

---

## 1. 问题与根因

用户截图里的现象:单行圈注准确;跨行选区被画成一个罩住整段、压到相邻行的大椭圆。

根因在 **上游 `Circled` 把 `mode` 固定成 `"box"`**(`src/components/ui/circled.tsx`):

- `useMarkInk` 在 `box` 模式下先把宿主的所有行矩形合并成一个包围盒
  (`use-mark-ink.tsx` 的 `mode === "box"` 分支),再用 `circledRecipe` 画一个椭圆;
- `circledRecipe` 的 `loopRadii` 发现 `h > ch * 1.5`(盒高超过一行)时,
  改用更大的半径(`tw * 1.08 + …`, `th * 1.32 + …`)—— 就是那个巨大的椭圆。

这与 Phase 3 的 `docs/spike-annot/FINDINGS.md` §5.6 记录一致。

**不改存储格式**:正文仍然是 `<span data-annot="circle">文字</span>`,
改的只是渲染层。

---

## 2. 改动

只动了一个文件:`src/components/annotation/annotation-mark.tsx`(外加验收脚本与文档)。

| 之前 | 现在 |
|---|---|
| `AnnotationMark` → `Annotate type="circle"` → `Circled(mode="box")` | `AnnotationMark` 对 circle 走自己的 `CircleMark` |
| 多行合并成一个盒子 → 一个大椭圆 | `useMarkInk({ mode: "lines" })` → 每行一个椭圆 |
| —— | 单行(`n === 1`)仍委托上游 `circledRecipe.draw`,形态逐像素不变 |

实现要点:

1. **逐行矩形**:`mode: "lines"` 让 `useMarkInk` 对每个合并后的行矩形单独出帧;
   `mergeLineRects` 已经把同一行的碎片矩形并成水平并集,并过滤掉高/宽 < 0.5px 的碎片。
2. **每行一个手绘椭圆**:新建 `perLineCircledRecipe`(`{ ...circledRecipe, draw }`),
   多行时用 `loopLines + squareUp` 画椭圆:
   - 水平半径 = `行宽 / 2 + max(5px, fs × 0.32)` —— 字形盒外每侧 4–6px;
   - 竖直半径沿用上游单行公式(`th × 1.18 + fs × 0.08 + 2`);
   - `loose: 0` 关掉 loopLines 的随机倾斜。实测倾斜在长椭圆上会被 `squareUp`
     的重投影放大:最宽的一行多探出 25px,不再「贴着这一行」;
     `breathe 0.008` / `drift 0.003–0.012` 保留一点点半径起伏与收笔开口。
3. **种子**:每个椭圆用 `${seed}:${i}`(`i` 是行号),行间抖动不同、刷新稳定。
4. **单行回归**:`id` / `rev` 沿用 `circledRecipe`,`n === 1` 直接调用上游 `draw`,
   连 ink 随机流都一样 —— 实测单行笔迹包围盒与改动前完全一致
   `x 460.5 y 204.3 w 239.6 h 28.4`。

没有改 `src/lib/ink/**` 与 `src/components/ui/**` 的 vendored 代码。

---

## 3. 验收数据

`node scripts/verify-phase32.mjs <url> --width=…`(生产构建 `next start -p 3061`)。

### 1440 宽

| 宿主 | 行数 / 椭圆数 | 每行水平外扩 L / R | 竖直外扩 T / B | 椭圆高 / 行高 |
|---|---|---|---|---|
| 单行 | 1 / 1 | 14.1 / 13.2 | 2.2 / 4.2 | 28.4 / 22 |
| 跨两行 | 2 / 2 | 5.6 / 5.5 · 6.4 / 4.7 | 2.0 / 4.7 · 2.0 / 5.5 | 28.7–29.6 / 22 |
| 跨三行 | 3 / 3 | 7.4 / 6.1 · 7.4 / 5.0 · 8.6 / 7.2 | 1.5–1.9 / 4.2–5.1 | 28.0–29.0 / 22 |

- 单行保持上游椭圆的原有外扩(约 14px);**多行逐行椭圆为 4.7–8.6px**,远小于旧版跨行椭圆的
  25px+。
- 椭圆高度 28–30px,行距 30.2px:只圈自己这一行,不进入相邻行的字形区。

### 375 宽

跨行圈注自然随换行拆成 4 / 6 个椭圆(单行那条也因换行变成 2 个),全部通过同一判据。
页面无横向溢出(沿用 Phase 3 的 `overflow-x-clip`)。

### 编辑器预览

`/note/new` 的「写入」分屏预览(右栏)与「阅读」tab 使用同一个 `NoteContent` 管线:
注入一段跨行圈注后,预览里 3 行 → 3 个椭圆,单行 → 1 个。见 `editor-preview.png`。

### 控制台 / hydration

生产构建,`scripts/console-check.mjs`:**console 0 条、异常 0 条、hydration 0 条**。
（`AnnotationMark` 变成客户端边界后,SSR 与首帧仍然都是 0 个笔迹 SVG,测量是 post-hydration
的普通状态更新。）

---

## 4. 截图清单(`docs/phase32/shots/`)

| 文件 | 内容 |
|---|---|
| `before-circles.png` | 改前(大椭圆),1440 特写 |
| `before-full.png` | 改前整页 |
| `after-circles.png` | 改后同一区域(逐行圈) |
| `after-zoom-2line.png` | 跨两行特写(3×) |
| `after-zoom-3line.png` | 跨三行特写(3×) |
| `after-full.png` | 改后整页(1440,浅色) |
| `after-375.png` | 375 窄屏整页 |
| `after-dark.png` | 深色桌面整页(纸仍浅色) |
| `editor-preview.png` | 编辑器实时预览(3 行 → 3 圈,单行 → 1 圈) |

---

## 5. 复现

```bash
# 1) 造验收笔记(输出 id 到 .shots/seed-phase32-ids.json)
python scripts/seed-phase32.py

# 2) 生产构建 + 起服务
pnpm build
pnpm exec next start -p 3061

# 3) 逐行圈注验收(1440 / 375)
node scripts/verify-phase32.mjs http://localhost:3061/note/<id> --width=1440
node scripts/verify-phase32.mjs http://localhost:3061/note/<id> --width=375

# 4) 截图
node scripts/annot-shot.mjs http://localhost:3061/note/<id> docs/phase32/shots/after-full.png --full --width=1440
node scripts/annot-shot.mjs http://localhost:3061/note/<id> docs/phase32/shots/after-375.png  --full --width=375
node scripts/annot-shot.mjs http://localhost:3061/note/<id> docs/phase32/shots/after-dark.png --full --dark --width=1440
node scripts/annot-shot.mjs http://localhost:3061/note/<id> docs/phase32/shots/after-zoom-2line.png --clip=340,240,660,90 --scale=3
node scripts/annot-shot.mjs http://localhost:3061/note/<id> docs/phase32/shots/after-zoom-3line.png --clip=320,345,780,115 --scale=3

# 5) 控制台
node scripts/console-check.mjs http://localhost:3061/note/<id> 9000
```

编辑器预览截图需要登录态,本次用一个临时用户驱动后立即删除(见交付时的本地脚本;
不写入仓库,避免在仓库里留账号相关代码)。

---

## 6. 边界与未做

- **存储格式未变**:仍是 `<span data-annot="circle">`,Memos 侧语义降级不变。
- **跨空行圈注**:CommonMark type-7 截断仍是已知限制(见 CLAUDE.md §6.1),本阶段不处理;
  编辑器正常操作不会选中跨空行内容加批注。
- **搜索跨标签盲区**:与服务端 `content.contains()` 的架构限制相同,不变。
- **单行椭圆的外扩**继续沿用上游(约 14px),本次没有收紧 —— 用户已接受该形态,
  且这样单行的笔迹与改动前逐像素一致。
- 未合并分支(按任务书要求)。

---

## 7. 验证对照

| 标准 | 结果 |
|---|---|
| 跨 2–3 行圈注逐行成圈,不压上下行 | ✅ `after-zoom-2line.png` / `after-zoom-3line.png` |
| 单行圈注回归为一个椭圆 | ✅ 1 行 / 1 svg;笔迹包围盒与改动前一致 |
| 编辑器预览同验 | ✅ 3 行 / 3 svg,单行 / 1 svg |
| 375 窄屏 | ✅ 自动拆成 4 / 6 个圈,无横向溢出 |
| 深色桌面抽查 | ✅ `after-dark.png` |
| 控制台 hydration | ✅ 0 条 |
| `pnpm lint` | ✅ 0 error(仅仓库既有 5 条脚本 warning) |
| `pnpm build` | ✅ 通过 |
