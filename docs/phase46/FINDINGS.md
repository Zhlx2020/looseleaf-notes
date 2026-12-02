# Phase 46 发现:画布纸纹可见性

日期:2026-12-02 · 分支 `feature/p46` · 验收端口 3051

---

## 1. 问题定性

p38 的纹理层**确实存在、变量也有值**(生产 HTML 里 `--ll-tex-fibre` 为 base64 PNG,
叠层 `pointer-events:none` + `mix-blend-multiply` + `opacity-50`),但**太淡**:

- 空白画布 2x 特写的亮度标准差只有 **0.83**、相邻像素平均绝对差 **0.071**;
- 同屏的 `.ll-paper` 面板头部(同一张 Paper 的纸面)是 **5.3 / 1.9**。

也就是说画布与旁边纸卡的纹理强度差了一个数量级,肉眼看起来就是「无纹理面板」。
根因不是层级或变量失效,而是 **50% 不透明度 + 只有 fibre/cloud 两层** 把纸纹压没了。

---

## 2. 改动(只动 `src/components/canvas/note-canvas.tsx`)

纹理叠层从:

```tsx
className="... opacity-50 mix-blend-multiply"
backgroundImage: "var(--ll-tex-fibre), var(--ll-tex-cloud)"
backgroundSize: "240px 240px, 720px 720px"
```

改为:

```tsx
className="... opacity-80 mix-blend-multiply"
backgroundImage:
  "var(--ll-tex-fibre), var(--ll-tex-relief), var(--ll-tex-mottle), var(--ll-tex-cloud)"
backgroundSize: "200px 200px, 176px 176px, 600px 600px, 640px 640px"
```

| 参数 | 改前 | 改后 | 理由 |
|---|---|---|---|
| 不透明度 | 0.5 | **0.8** | 任务书区间 0.65–0.8 的上限;0.8 时画布与纸面统计值最接近 |
| 层数 | fibre + cloud | **fibre + relief + mottle + cloud** | relief 补细颗粒,mottle 补低频斑驳;与 `.ll-paper` 的 fibre/relief/cloud 同源 |
| fibre | 240px | **200px** | 瓦片缩小 = 纤维更细、更密 |
| relief | — | **176px** | 比站点默认 192px 略细 |
| mottle | — | **600px** | 比瓦片原生 720px 更密 |
| cloud | 720px | **640px** | 略密,避免大块云斑过散 |
| multiply | 保留 | **保留** | 只压暗纸面,不糊墨线 |
| pointer-events | none | **none** | 不拦绘制/选中/平移 |

p38 的取舍原样保留:纹理只在 DOM 层,不进 `exportPng()`,导出仍是纯纸色。
叠层仍在 `z-index: var(--ll-z-ink)`、位于画布之上、文字/选区浮层之下。

---

## 3. 量化对比(同一面板、同一 2x 截图)

截图方式:CDP `deviceScaleFactor=2` + clip `scale=1` → 输出像素 = **CSS × 2**。
统计量:亮度均值 `mean`、亮度标准差 `sd`、相邻像素平均绝对差 `grad`(纹理颗粒度)。

| 采样区 | 尺寸(输出像素) | mean | sd | grad |
|---|---|---|---|---|
| **改前** 空白画布特写 | 1280×760 | 244.76 | **0.83** | **0.071** |
| **改后** 空白画布特写 | 1280×760 | 239.80 | **5.04** | **1.46** |
| 同面板 `.ll-paper` 头部(纯纸,避开标题/按钮) | 600×52 | 241.61 | **5.58** | **2.03** |
| 同面板画布带(同框图内) | 720×360 | 240.32 | **4.62** | **1.46** |

- 改前 → 改后:sd **×6.1**,grad **×20.6**,肉眼从「几乎纯平」变成「可辨纸纤维/颗粒」。
- 画布 vs 同一张纸的纸面:sd 为纸面的 **83%**,grad 为 **72%**;均值只低 1.8/255
  (multiply 的预期压暗)。两者观感接近,画布略轻一点以保证墨线对比度。
- 首页「写一张」纸卡采样含红色/蓝色格线,sd 26.8 不能用来比较纹理强弱;
  因此以**同一面板的 Paper 头部**作为公平基准。

2x 特写与同框图见 `shots/`:
- `before-canvas-closeup-2x.png` / `after-canvas-closeup-2x.png`
- `before-paper-vs-canvas-2x.png` / `after-paper-vs-canvas-2x.png`(上方工具条纸面、下方画布,同框)
- `after-panel-paper-2x.png`(量化用的纯纸带)
- `after-site-paper-2x.png`(首页纸卡对照)

---

## 4. 不影响笔迹与导出

| 项 | 结果 |
|---|---|
| 纹理层 `pointer-events` | `none` |
| 纹理层 `mix-blend-mode` | `multiply` |
| 合成指针事件画一笔 | 墨色像素 0 → 345,未被拦截 |
| 笔迹观感 | `after-canvas-drawn.png`:黑线平滑,纹理只在纸面,不啃边 |
| 导出 PNG 空白纸面 32×32 取样 | R/G/B 均值 248/245/238,**标准差 0/0/0** |
| 导出图实体 | `after-export.png`(672×252) |

导出取样正好是 `--ll-paper`(#f8f5ee),说明纸纹没有进 PNG,分享图/保存链路零改动。

---

## 5. 深色

- 系统 `prefers-color-scheme: dark` 下打开空白画板:纸面 mean **239.8**(与浅色完全一致),
  纹理统计也一致 —— 纸恒浅色,符合 §3.6。
- 截图:`after-canvas-dark-full.png` / `after-canvas-dark-2x.png`。
- **既有情况(不在本任务文件范围)**:画板从编辑器 `/note/new` 打开,而
  `globals.css` 的深色桌面规则只覆盖 `.ll-timeline-desk / .ll-note-desk`,
  不含 `.ll-editor-desk`,所以深色系统下编辑器桌面仍是浅色。
  这与 p46 的纸纹改动无关;本阶段只验证「深色下纸仍浅」,未改其他文件。

---

## 6. 验收

```bash
pnpm lint    # 0 error(5 条既有 scripts warning)
pnpm build   # 通过
TAG=after BASE=http://localhost:3051 node scripts/verify-phase46.mjs
```

断言全部 PASS:

- 纹理层存在、`pointer-events:none`、multiply、80% 不透明度
- 纹理层不阻止绘制
- 画板保存产出 canvas.png
- 导出 PNG 不含纸纹(纸面均匀,sd 0)
- 深色系统下画布纸仍浅色(mean 239.8)
- 控制台无 error

`before-report.json` / `after-report.json` 保存了两轮的原始统计与断言。

---

## 7. 文件

| 文件 | 说明 |
|---|---|
| `src/components/canvas/note-canvas.tsx` | 唯一产品代码改动:纹理叠层参数 |
| `scripts/verify-phase46.mjs` | 验收脚本(截图、像素统计、导出、深色) |
| `docs/phase46/shots/*` | 截图与统计报告 |

STATUS: DONE
