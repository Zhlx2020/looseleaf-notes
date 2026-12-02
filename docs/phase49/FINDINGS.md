# Phase 49 发现:画板导出带纸纹(推翻 p38 取舍)

日期:2026-12-02 · 分支 `feature/p49` · 验收端口 3054

---

## 1. 做法

p38/p46 的纸纹只铺 DOM 叠层,`exportPng()` 的产物是纯纸色(`#f8f5ee`,sd 0)。
本阶段在**保存链路的浏览器端、上传前**做离屏合成,让导出位图与屏幕同观感:

```
exportPng() → readScenePng() 取场景 → 离屏 canvas 重绘像素
→ multiply 纸纹 → writeScenePng() 场景写回 → data URL → Server Action
```

改动(任务书白名单内):

| 文件 | 内容 |
|---|---|
| `src/lib/canvas/theme.ts` | `CANVAS_PAPER_TEXTURE`(唯一参数源)+ `canvasPaperTextureStyle()`(DOM 叠层样式)+ `readCanvasPaperTextures()`(解析 `--ll-tex-*` 为 data URL)+ `paintPaperTexture()`(multiply 合成)+ `exportedPaperPng()`(导出入口,含回退) |
| `src/components/canvas/note-canvas.tsx` | `save()` 里 `exportPng()` 后过一遍 `exportedPaperPng()`;DOM 叠层改用共享样式函数 |

场景数据**不变**:合成只动像素。关键坑是「直接 `canvas.toBlob()` 会把引擎嵌在
PNG 里的 `memos-canvas` zTXt 块丢掉,画板再也无法读回矢量场景」—— 所以先
`readScenePng()` 取场景、合成后用上游 `writeScenePng()`(`exportPng` 内部走的就是它)
重新编码,像素变、场景块原样写回。验收实测:保存后再打开画板,笔迹完整恢复(ink=732)。

## 2. 合成语义(与 CSS 的对应)

CSS 叠层是「一层 4 张背景图 + `opacity:.8` + `mix-blend-multiply`」。
canvas 里等价于:**先把 4 张纹理按 source-over 叠进一张离屏层(倒序画,列表首项在最上),
再整层以 `globalAlpha=0.8` + `globalCompositeOperation="multiply"` 一次压到画面**。
不是每层各乘一次(探针实测两种写法只差 0.14 sd,但语义上整层一次才与 CSS 一致)。

平铺缩放:纹理资源是 2x 位图(fibre 480px → CSS 200px 等),pattern 用
`tile / bmp.width` 缩放,与 `background-size` 对齐。`CANVAS_PAPER_TEXTURE` 的
层序/尺寸/透明度与 p46 定版完全一致(fibre 200 / relief 176 / mottle 600 / cloud 640 × 0.8),
JSX 与合成读同一份常量,参数不会再漂移。

## 3. 量化证据(纯纸面,36×36 @ 导出图左上角 vs 屏幕 2x 特写)

| 采样 | mean | sd | 备注 |
|---|---|---|---|
| 屏幕 DOM 叠层(2x 特写) | 240.34 | **4.58** | p46 后的基准 |
| 导出 PNG 纸面(合成后) | 242.84 | **3.12** | 屏幕的 68%,同量级 |
| 改前导出(p46 实测) | 243.7 | **0** | 纯色 |
| 探针:纯合成(4 层整层 multiply) | 239.4 | 5.18 | 与 DOM 叠层 4.58 基本一致 |

导出略轻于屏幕(68%)是取样位置差异:屏幕特写含 200/176px 细纹理高梯度区,
36×36 小窗只覆盖局部;肉眼对照 `shots/after-screen-vs-export.png` 两侧纹理观感一致。

**中途的假警报**:第一次验收取样 160×160,sd 冲到 40.9 —— 不是合成过头,
是导出按内容 bounds+24 场景 px(padding=48 输出 px)裁切,起笔点正好落在
bounds 角上,取样框切进了墨迹(min 39 是黑墨)。缩到纯 padding 区(36×36)后
即回落到 3.12。教训:**导出图的「纸面」只有 bounds 外那圈 padding**,取样勿越界。
探针脚本 `scripts/probe-texture.mjs` 留了 6 种合成变体的对比数据可复跑。

## 4. 体积与回退

- 832×372 导出:合成后 **564 KB**(PNG),与改前同尺寸导出同一量级
  (纹理是低幅噪声,zTXt 场景块 ~压缩后几 KB,不主导体积)。
- 回退(全部不阻塞保存,原样导出):
  - `--ll-tex-*` 解析不到 data URL(`none`/外链/SSR)→ 跳过该层;全缺则原样导出
  - 场景解析失败(`readScenePng` 返回 `scene:null`)→ 原样导出
  - 位图解码 / pattern / 编码异常 → catch 后原样导出
  - 纹理 data URL 解码按模块级缓存(每次保存复用,失败不缓存)

## 5. 验收

```bash
pnpm lint    # 0 error(5 条既有 scripts warning)
pnpm build   # 通过
BASE=http://localhost:3054 node scripts/verify-phase49.mjs
```

断言全 PASS(`shots/after-report.json`):

- 画板保存产出 canvas.png
- **导出 PNG 带纸纹**(纸面 sd 2.62/3.23/3.68,改前 0/0/0)
- **纸纹强度与屏幕同量级**(3.12 ≤ 4.58×2)
- 笔记正文出现画板图(宝丽来内肉眼可见纸纹,`after-note-polaroid-2x.png`)
- **再编辑画板:场景仍能读出并渲染**(ink=732,`after-reopen.png`)
- 控制台无 error

截图(`docs/phase49/shots/`):`after-screen-paper-2x.png`(屏幕)、
`after-export.png`(导出原图)、`after-screen-vs-export.png`(并排对照)、
`after-note-polaroid-2x.png`(保存后笔记内观感)、`after-reopen.png`(再编辑)、
`probe-css-ref.png`(纯 CSS 叠层参照)。

## 6. 备注

- 上传链路(`actions.ts` 的 data URL 契约)零改动:合成发生在 blob 阶段,
  `saveDrawing` 收到的仍是一张 PNG data URL。
- 分享图(`share/render.ts`)已有自己的纹理路径,本阶段未动。
- dev-only 噪声:`/note/new` 的 `unstable value Date.now()`( getSession,同 p38),与改动无关。

STATUS: DONE
