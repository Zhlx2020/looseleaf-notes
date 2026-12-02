# Phase 52 发现:画板纸纹去掉黑褐大斑点,回到笔记页纸面观感

日期:2026-12-02 · 分支 `master` · 验收端口 3061(dev)· CDP 端口 9364

---

## 1. 问题定性

用户反馈:画板(手绘画板弹层)背景出现**黑褐色斑点纹理**,不好看。

定位到的根因在 `src/lib/canvas/theme.ts` 的 `CANVAS_PAPER_TEXTURE`:

| 参数 | 改前(p46 定版) | 笔记页纸面(官方构成) |
|---|---|---|
| 层 | fibre + relief + **mottle** + cloud | fibre + relief + cloud |
| 瓦片尺寸 | 200 / 176 / **600** / 640 | 240 / 192 / 720 |
| opacity | 0.8 | 无额外衰减(1) |
| blend | multiply | multiply |

- **mottle 是 p46 为了「让纸纹看得见」临时加的一层**:600px 瓦片、层内是低频灰云,
  叠上去就是用户看到的**大块灰褐斑**。官方纸面构成(`globals.css` `.ll-paper::before`
  的 `ll-tooth-cold`)**没有这一层**。
- p46 还把瓦片从官方的 240/192/720 缩到 200/176/640(更密),4 层 + opacity 0.8
  multiply 叠在一起,纸面整体发脏。

实测(瓦片叠到纸色 `#f8f5ee` 之后的实际观感,`scripts/probe-canvas-paper.mjs`):

| 瓦片 | 位图 | 完全透明像素 | 叠纸色后亮度 min |
|---|---|---|---|
| fibre | 480px | 98.9% | 205.9 |
| relief | 384px | 15.1% | 196.5 |
| **mottle** | 180px | 5.9% | **228.4**(低频灰云,面积大) |
| cloud | 240px | 4.3% | 240.3 |

mottle 的单像素并不很黑,但它是**大面积低频**的灰云 → 肉眼看就是「脏斑」,
而不是「纸纤维」。这解释了为什么纯像素阈值(如 dark230)抓不住它,
必须看**大尺度低频强度**。

---

## 2. 改动(只动画板纸纹相关的两个文件)

### `src/lib/canvas/theme.ts`

| 改动 | 内容 |
|---|---|
| 层组合 | 去掉 mottle,回到 **fibre + relief + cloud** |
| 瓦片尺寸 | 200/176/640 → **240 / 192 / 720**(与笔记页纸面同值) |
| 不透明度 | 0.8 → **1**(笔记页纸面没有额外衰减;画板要一致就不该再压一层灰) |
| 混合模式 | 仍是 **multiply**,但从常量里出(`blend`),不再由 JSX 单独写 |
| 单一事实来源 | `opacity` / `blend` 一并进 `CANVAS_PAPER_TEXTURE`;`canvasPaperTextureStyle()` 一起吐出,DOM 叠层与导出合成读同一份 |
| 导出倍率 | 新增 `CANVAS_EXPORT_SCALE = 2`,导出位图按 2 倍铺瓦片(见 §4) |

### `src/components/canvas/note-canvas.tsx`

| 改动 | 内容 |
|---|---|
| DOM 叠层 | 去掉 `opacity-80 mix-blend-multiply` 两个 class,改由 `canvasPaperTextureStyle()` 的 inline style 提供(消除第二事实来源) |
| 保存链路 | `handle.exportPng({ scale: CANVAS_EXPORT_SCALE })` + `exportedPaperPng(raw, { tileScale: CANVAS_EXPORT_SCALE })` |

> 颜色一律走 CSS 变量(`--ll-tex-*`),本阶段没有引入任何硬编码颜色。
> `src/lib/ink/**` 与 `src/components/ui/**`(vendored 上游源码)**未改**。

---

## 3. 屏幕观感:画板 vs 笔记页纸面

参照物 = 笔记页纸面的**原样构成**(globals.css `.ll-paper::before` 的
veil + fibre/relief/cloud + `--ll-paper-light`),尺寸与画板纸面一致(1980×1230 设备 px)。

低频强度 `lowSd96 / lowSd144` = 区域按 96 / 144 设备 px 分块平均后的亮度标准差
(块越大越只看得见大尺度灰斑;mottle 就在这一档暴露)。

| 采样 | mean | sd | grad | lowSd96 | lowSd144 |
|---|---|---|---|---|---|
| **改前** 画板整块纸面 | 239.35 | 5.32 | 1.47 | **2.86** | **2.61** |
| 笔记页纸面(参照) | 240.25 | 5.60 | 1.95 | 2.24 | 2.12 |
| **改后** 画板整块纸面 | 241.23 | 5.21 | 1.73 | **0.87** | **0.66** |

- 大尺度灰斑强度 **2.86 → 0.87**(笔记页纸面本身是 2.24)—— 斑点消失,
  而且比笔记页纸面还平(因为画板没有 `--ll-paper-light` 的斜向柔光)。
- 细颗粒仍在:sd 5.21、grad 1.73,与笔记页纸面(5.60 / 1.95)同量级 → **仍有细腻纸感**。

---

## 4. 屏幕 vs 导出(硬要求:同观感)

| 指标 | 屏幕纸面 | 导出 PNG 纸面 | 判定 |
|---|---|---|---|
| mean | 241.32 | 241.18 | 一致 |
| sd | 5.216 | 5.242 | 一致 |
| grad | 1.734 | 1.733 | 一致 |
| 低频强度 lowSd16 | 1.935 | 1.861 | 一致 |
| **颗粒尺度**(每 100 CSS px 的特征数) | 32.2 | 32.6 | 一致 |

导出图(832×372)是**场景 CSS px × 2** 的设备像素,而屏幕瓦片按 CSS px 铺 ——
所以合成时瓦片也必须按 2 倍铺,否则导出里的纹理会比屏幕**细一倍**。
这是改前就存在的偏差(实测颗粒尺度 49.3 vs 屏幕 33.3),本阶段用
`CANVAS_EXPORT_SCALE` 显式统一,改后 32.6 vs 32.2 对齐。

> 已知不可消除的差异:导出图按**内容 bounds + 24 场景 px** 裁切,
> 瓦片相位从裁切原点起算,和屏幕上同一绝对位置的相位不同。
> 这是裁切语义决定的,不影响「同观感」(同种纹理、同尺度、同强度)。

---

## 5. 验收

```bash
pnpm build   # 通过
pnpm lint    # 0 error(6 条既有 scripts warning)

# 改后
BASE=http://localhost:3061 TAG=after node scripts/verify-phase52.mjs
# 改前(把两个文件 checkout 回 HEAD 再跑)
BASE=http://localhost:3061 TAG=before node scripts/verify-phase52.mjs
```

| 断言 | 改前 | 改后 |
|---|---|---|
| 导出纹理颗粒尺度与屏幕一致 | **FAIL**(49.3 vs 33.3) | PASS(32.6 vs 32.2) |
| 画板纸面无黑褐大斑点(大尺度低频不高于笔记页纸面) | **FAIL**(2.86/2.61 vs 2.24/2.12) | PASS(0.87/0.66) |
| 导出纸面亮度与屏幕接近 | PASS | PASS |
| 导出纸面不是纯平(带纸纹) | PASS | PASS |
| 导出纸面观感与屏幕一致(低频强度) | PASS | PASS |
| 屏幕纸面(整块)与笔记页纸面观感一致 | PASS | PASS |
| 画板纸面仍有细腻纸感(sd ≥ 3) | PASS | PASS |
| 纹理层不拦绘制(multiply + pointer-events:none) | PASS | PASS |
| 再编辑画板:场景仍能读出并渲染 | PASS(ink=732) | PASS(ink=732) |
| 控制台无 error | PASS | PASS |

`before-report.json` / `after-report.json` 保存了两轮原始统计与断言。

### 截图(`docs/phase52/shots/`)

| 文件 | 内容 |
|---|---|
| `before-screen-full.png` / `after-screen-full.png` | 画板**全貌**:改前可见大块灰褐斑,改后是干净的暖白纸 |
| `before-screen-closeup-2x.png` / `after-screen-closeup-2x.png` | 画板纸面 **2x 特写** |
| `before-screen-paper-whole-2x.png` / `after-screen-paper-whole-2x.png` | 整块画布纸面(斑块是大尺度的,只看角落看不出来) |
| `after-notepaper-ref-2x.png` | 笔记页纸面参照(globals.css 原样构成) |
| `before-export.png` / `after-export.png` | 实际保存下来的 `canvas.png` |
| `after-screen-vs-export.png` | 屏幕纸面 ↔ 导出图并排(左屏幕 / 右导出) |
| `probe-strip.png` / `probe-strip2.png` | 参数选型探针:候选叠层 vs 笔记页纸面 |

---

## 6. 文件

| 文件 | 说明 |
|---|---|
| `src/lib/canvas/theme.ts` | 纸纹常量(层/尺寸/opacity/blend)+ 导出倍率 |
| `src/components/canvas/note-canvas.tsx` | DOM 叠层样式来源 + 保存链路的导出倍率 |
| `scripts/verify-phase52.mjs` | 验收脚本(截图、像素统计、保存、导出、再编辑) |
| `scripts/probe-canvas-paper.mjs` / `probe-canvas-paper2.mjs` | 参数选型探针(瓦片性质 + 候选叠层对比) |

STATUS: DONE
