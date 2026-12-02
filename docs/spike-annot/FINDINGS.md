# Phase 3 —— 笔记详情页与批注层:实测结论

> 日期:2026-11-30
> 环境:Windows 10 Pro / Chrome 158(headless, `--disable-lcd-text`)/ Next.js 16.4.6(Turbopack, PPR + Cache Components)/ React 19.3
> 后端:Memos 26.11.3 @ `http://localhost:8081`
> 验收笔记:`memos/XpejKGENLpkRie4LJiBZtn`(`http://localhost:3001/note/XpejKGENLpkRie4LJiBZtn`)
> 截图:`docs/spike-annot/*.png`

---

## 0. 做了什么

| 文件 | 作用 |
|---|---|
| `src/lib/markdown/schema.ts` | `rehype-sanitize` 白名单(默认 schema + `u`/`mark` + `span[dataAnnot]` + 危险容器整块 strip) |
| `src/lib/markdown/annotate.ts` | rehype 插件:把 `span[data-annot]` / `s` / `del` / `u` / `mark` 标成批注,并按文档顺序分配稳定种子 |
| `src/lib/markdown/types.ts` | `AnnotKind` / `MarkKind` |
| `src/components/annotation/note-content.tsx` | 服务端 Markdown 渲染器(remark-gfm → rehype-raw → rehype-sanitize → rehype-annotate) |
| `src/components/annotation/annotation-mark.tsx` | 批注种类 → Looseleaf `Annotate` 的映射 |
| `src/app/note/[uid]/page.tsx` | 笔记详情页(重写) |
| `src/app/note/[uid]/error.tsx` | 错误边界(严肃样式,不用手绘) |
| `src/app/note/note.css` | 笔记页样式:深色桌面覆盖 + 正文排版 |

**批注到组件的映射**(全部走 vendored 的 `Annotate`,笔迹来自 ink 引擎):

| 存储 | 组件 | 笔 |
|---|---|---|
| `<span data-annot="highlight">` | `Highlight` | `hi`(`--ll-hi`,只作背景) |
| `<span data-annot="circle">` | `Circled` | `red`(`--ll-red`) |
| `<span data-annot="underline">` | `Underline` | `red` |
| `<span data-annot="scribble">` | `Scribble` | `pencil`(`--ll-pencil`) |
| `<s>` / `<del>` | `Strike` | `red` |
| `<u>` | `Underline` | `red` |
| `<mark>` | `Highlight` | `hi` |

**管线顺序(不能换)**:`remark-parse → remark-gfm → remark-rehype(allowDangerousHtml) → rehype-raw → rehype-sanitize → rehype-annotate`。
`rehype-raw` 必须在 sanitize 之前(先把内联 HTML 解析成 hast,再过滤);`rehype-annotate` 在 sanitize 之后,它产出的 `dataAnnotKind` / `dataAnnotSeed` 是我们自己的属性,不需要再过白名单。

---

## 1. 风险一:字体度量偏移 —— **未观察到,基线误差 0px**

`useMarkInk` 的 `fontRatios` 用 canvas `measureText("x")` / `("H")` / `("p")` 量**拉丁字形**,再用 `base = asc/(asc+desc) × 行盒高度` 推算基线。中文 fallback 字体比例不同的话,高亮/下划线会整体上下偏移。

**实测方法**:在真实页面里插入一个零宽 `inline-block` + `vertical-align: baseline` 的探针(它的底边就落在基线上),拿到真实基线,再和 `fontRatios` 推算值对比。

```
字体栈: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", …, "Microsoft YaHei", …
font-size 16.32px / line-height 30.192px
canvas 量到的比例: asc 1.020  desc 0.250  xh 0.540  cap 0.760  pdesc 0.250
行盒高度 h = 21px
推算基线 = round(1.020/(1.020+0.250) × 21) = 17px
真实基线 = 17px
误差 = 0px(0.000em)
```

**像素级复核**(`light-full.png`,第一段):高亮带 `y 229–246`,文字字形 `y 230–245` —— 高亮比字形上缘高 1px、下缘低 1px,正好包住字身,不越到上一行/下一行。
(笔迹 `<g>` 包围盒相对文字行盒:`上 -1.3 / 下 -1.1`,即完全落在行盒内。)

逐条看(`zoom-marks.png`,同一段里的五种批注):

| 批注 | 观察 |
|---|---|
| 高亮 | 黄色带正好盖住字身,跨行时按行分片,两端是手绘的不齐边 |
| 圈注 | 红色椭圆贴着文字走,首尾略有重叠(手绘圈的正常形态) |
| 下划线 | 位于基线下方,不压字 |
| 删除线 | 红线从字身中部穿过 |
| 涂鸦 | 铅笔乱线覆盖整段 |

**结论**:在 Microsoft YaHei 16.32px / line-height 1.85 下,**没有偏移**。拉丁字形推出的比例对这套中文字体栈是成立的(`asc/(asc+desc)` 在不同字体间差异很小)。
**但这不是"证明所有中文字体都没问题"**:苹方 / 思源 / 不同字号下仍可能有 1–2px 级偏差,没有条件逐一验。

---

## 2. 风险二:SSR hydration —— **0 条 error / warn / 异常**

`scripts/console-check.mjs`(CDP 直采 `Runtime.consoleAPICalled` / `Runtime.exceptionThrown`,不依赖页面内探针),对生产构建(`pnpm start`)的笔记页:

```
console 消息 0 条, 异常 0 条
-- hydration 相关 (0) --
-- error (0) --
-- warning (0) --
-- 未捕获异常 (0) --
```

为什么没有 mismatch(与 Phase 0 的结论一致):

- SSR 输出里批注的 `data-ink` SVG 数量 = 0(`drawn` 依赖客户端测量);
- 客户端**首次**渲染时 `measured` 仍是 `null`,同样 0 个 SVG → 与 SSR 一致;
- 之后 `ResizeObserver` / `document.fonts.ready` 触发测量,`setState` 补上 SVG —— 这是 **post-hydration 的普通状态更新**,不是 mismatch。

另外,Motemarkdown 渲染器是**服务端组件**(没有 `"use client"`),整条 remark/rehype 管线不进客户端 bundle;只有批注元素是客户端边界。种子由 rehype 插件按文档顺序生成,服务端与客户端一致,所以笔迹形状也不会在 hydration 后跳变。

---

## 3. 风险三:行矩形溢出 —— **未复现,Δw ≤ 0.1px**

`useMarkInk` 用 `host.getClientRects()` 量行矩形。BRIEF 担心:批注跨到 `<strong>` / 链接里时,浏览器可能返回覆盖整行的单个大矩形,笔迹盖到相邻内容。

**实测方法**(`scripts/annot-measure.mjs`):对每个批注宿主,同时取

1. `host.getClientRects()`(上游的依据),
2. 遍历宿主内所有 TextNode,`Range.selectNodeContents()` 取矩形再按行合并(理论上的"真值"),

逐行比较宽度差 `Δw`。`<mark>` 自带 `padding-inline: 0.12em`(配负 margin),比较时扣掉宿主自身的左右 padding。

1440 宽下的全部 11 个批注:

| # | 类型 | 段落 | host 行 | text 行 | Δw | 行内元素 |
|---|---|---|---|---|---|---|
| 0 | highlight | 这一段验中文批注的垂直位置… | 1 [585+400] | 1 [587+400] | 0.1px | – |
| 1 | circled | 圈注:把这几个字圈起来… | 1 [408+131] | 1 [408+131] | 0px | – |
| 2 | underline | 下划线:这段文字下面… | 1 [424+245] | 1 [424+245] | 0px | – |
| 3 | strike | 删除线:这句话写错了… | 1 [424+167] | 1 [424+167] | 0px | – |
| 4 | scribble | 涂鸦:涂掉这一段… | 1 [408+82] | 1 [408+82] | 0px | – |
| **5** | **highlight** | **这一句故意让批注跨到加粗和链接上…** | **2 [634+420 / 369+33]** | **2 [636+420 / 371+33]** | **0px** | **strong, a** |
| **6** | **circled** | **再来一个长一点的圈注…** | **2 [673+383 / 371+465]** | **2 [673+383 / 371+465]** | **0px** | **strong, a** |
| **7** | **underline** | **跨行内元素的下划线…** | **1 [522+412]** | **1 [522+412]** | **0.1px** | **strong, a** |
| 8 | highlight | 下面这些必须被剥掉… | 1 [520+273] | 1 [522+273] | 0px | – |
| 9 | underline | 列表项二,带 下划线批注 | 1 [489+82] | 1 [489+82] | 0px | – |
| 10 | highlight | 引用块里也可以有 高亮 | 1 [523+33] | 1 [525+33] | 0px | – |

**结论**:跨 `<strong>` 与 `<a>` 时,`host.getClientRects()` 返回的仍然是**按行分片的、贴合文字**的矩形,没有退化成整行大矩形。`Δw` 全部 ≤ 0.1px。**没有采用 `Range.selectNodeContents()` 的替代测量** —— 上游的 `getClientRects()` 在本场景下已经准确,改它反而是给 vendored 代码加复杂度。

跨行内元素的可视复核见 `zoom-cross-inline.png`:高亮从「前面是普通文字,」一路穿过 `<strong>这里是加粗</strong>`、`<a>链接</a>` 到行尾,并在第二行继续;第二行只覆盖到「文字。」,**没有溢到「笔迹不能溢到这一行以外。」**。

**一个需要记录的边界**:圈注用的是 Looseleaf `Circled` 的 `mode: "box"` —— 多行批注会画成**一个跨两行的大椭圆**,而不是每行一个圈。这是上游组件的行为,不是溢出;但它确实会探出文字盒(实测第一行上方 3.1px / 下方 7.1px,两行版下方 47.6px),落在行距里,没有压到相邻段落。

---

## 4. sanitize 实测

验收笔记里特意放了恶意/边界内容,渲染后的 HTML 实测:

| 输入 | 结果 |
|---|---|
| `<script>alert("xss")</script>` | 标签与内容一起消失(默认 `strip: ['script']`) |
| `<span onmouseover="alert(1)" style="color:red" data-annot="highlight">` | `onmouseover` 与 `style` 都被剥离;**高亮语义保留** |
| `[点我](javascript:alert(1))` | `href` 被剥掉,只剩文字 |
| `<img src="x" onerror="alert(1)">` | `onerror` 被剥离(该用例在截图前已从笔记里删掉,避免出现坏图占位) |
| `<span data-annot="circle">` / `"underline"` / `"scribble"` | 保留 |
| `<s>` | 保留,并渲染成手绘删除线 |

`rehype-sanitize` 用 hast 属性名(camelCase),所以 schema 里写 `dataAnnot`;序列化回 HTML 自动变 `data-annot`。

**关于 `clobberPrefix`**:BRIEF 建议设 `clobberPrefix: ""`,否则"属性会被加前缀导致失效"。实测下来这条**不适用于 `data-annot`** —— `hast-util-sanitize` 只给 `clobber: ['ariaDescribedBy','ariaLabelledBy','id','name']` 里的属性加前缀,`dataAnnot` 不在其中。所以这里**保留默认的 `user-content-` 前缀**(它保护 `id`/`name` 不被 DOM clobbering),`dataAnnot` 照常保留。

---

## 5. 额外发现(不在 BRIEF 的三条风险里)

### 5.1 `Paper` 的 face 渲染路径(`curl` / `edge≠cut`)在本机画不出来

最初给笔记页的 `Paper` 加了 `curl`(宪法 §3.9 说这是"纸感的关键"),截图里纸面变成**中间一条 46px 宽的竖条**,其余全是桌面色。逐层排查:

- `data-slot="paper-face"` 的盒模型是对的(776×1376,`opacity: 1`、`visibility: visible`、`background-color: #f8f5ee`);
- 去掉 `clip-path`、甚至把它的背景强制改成纯红,都**只画出中间一条窄带**;
- 换 `edge="deckle"`(同样走 face 路径)也一样;
- 用默认 `edge="cut"`(走 `.ll-paper::before` 的 CSS 背景)就正常。

即:Looseleaf 的 `paper-face` 层(绝对定位 + `clip-path: path()` + 大尺寸)在这个 headless Chrome 里不渲染。`src/lib/ink/**` 与 `src/components/ui/**` 是 vendored 代码,按 §8.6 不动它,所以**笔记页改用默认的 `edge="cut"`** —— 这也和 Phase 2 的 `IndexCard` 一致。纸感由纸纹 + 投影 + 顶部胶带 + 状态贴纸 + 标题下的手绘线承担。
(Phase 0 的 `zoom-curl.png` 里 curl 是画出来的,所以这可能是环境/尺寸相关的渲染差异,不是"curl 一定坏"。没有条件在真实有头浏览器里复核。)

### 5.2 截图工具的坑(不是产品 bug)

用 CDP 的 `Page.captureScreenshot({ captureBeyondViewport: true, clip })` 截整页时,**绝对定位的笔迹 SVG 会被拉伸/错位**(高亮从横向色带变成一条竖条)。改成"先把视口高度拉到整页高度,再直接截视口"就正常了。`scripts/annot-shot.mjs` 已经按这个写法实现,并在注释里记了原因。

另外:**必须加 `--disable-lcd-text`**。LCD 次像素抗锯齿会给文字边缘染上蓝/橙色描边,像素分析会把这些当成"彩色笔迹",得出完全错误的结论。

### 5.3 窄屏横向溢出(已修)

圈注的笔迹会探出文字盒几像素,480px 宽时文档宽度比视口多 12px,撑出横向滚动条。给 `<main>` 加了 `overflow-x-clip`。实测 480 / 375 宽都不再溢出,贴纸也按 `hidden @xl:block` 正确隐藏。

### 5.4 深色桌面

宪法 §3.6:纸恒浅色,深色只作用在桌面,跟随系统。`globals.css` 的配色区不归本阶段改,所以在 `src/app/note/note.css` 里给笔记页做局部覆盖:

```css
@media (prefers-color-scheme: dark) {
  .ll-note-desk { --ll-desk: #2a2723; --ll-desk-deep: #211f1b; }
}
```

实测:深色桌面 `(42,39,35)` ≈ `#2A2723`,纸面仍是浅色 `(237,231,223)`(带纸纹),批注全部可见。见 `dark-full.png`。

### 5.5 两处与宪法/共享层的偏差(没有擅自改)

1. **浅色桌面不是宪法 §3.5 的 `#EDE7D9`**:`globals.css` 里 `--ll-desk` 是 `#a8c8bb`(薄荷绿)。BRIEF 把 `globals.css 的配色部分` 列为不许改,所以保持原样 —— 但这与宪法 §3.5 的「桌面背景(浅)`#EDE7D9`」不一致,**需要共享层的所有者统一**。时间线页和笔记页现在都用这个薄荷绿。
2. **404 状态码是 200**:`notFound()` 在 `<Suspense>` 流式渲染里抛出时,响应头已经发出去了,所以 HTTP 状态是 200,但页面内容和 `noindex` 都是正确的 not-found 页。这是 Next 16 PPR 的既有行为(Phase 2 的占位页同样),不是本次引入的。

### 5.6 多行圈注是一个大椭圆

`Circled` 的 `mode: "box"` 会把多行批注合并成一个盒子,画成**跨两行的大椭圆**(见 `light-full.png` 里"再来一个长一点的圈注"那段)。这是上游组件行为,视觉上像"把整段圈起来",没有压到相邻内容。

> **更新(Phase 32,2026-12-01)**:已修复。`src/components/annotation/annotation-mark.tsx` 不再把圈注交给 `Annotate`,而是直接调用 `useMarkInk` 并把 `mode` 设为 `"lines"`,逐行各画一个椭圆;单行仍委托上游 `circledRecipe`,形态不变。没有改 vendored 代码,存储格式也不变。详见 `docs/phase32/FINDINGS.md`。

---

## 6. 截图清单(`docs/spike-annot/`)

| 文件 | 内容 | 尺寸 |
|---|---|---|
| `light-full.png` | 浅色桌面,整页(标题、五种批注、跨行内元素、sanitize、普通 Markdown) | 1440×1499 |
| `dark-full.png` | 深色桌面,同一页(纸仍是浅色) | 1440×1499 |
| `zoom-marks.png` | 批注特写:高亮 / 圈注 / 下划线 / 删除线 / 涂鸦 五连(2×) | 1580×572 |
| `zoom-cross-inline.png` | 跨行内元素特写:高亮穿过 `<strong>` 与 `<a>`,换行后不溢出(3×) | 2220×337 |

---

## 7. 复现

```bash
# 1. 造验收笔记(输出 id 到 .shots/seed-phase3-ids.json)
python scripts/seed-phase3.py

# 2. 构建 + 起生产服务
pnpm build
pnpm start -p 3001

# 3. 截图
node scripts/annot-shot.mjs http://localhost:3001/note/<id> docs/spike-annot/light-full.png --full --width=1440 --height=900
node scripts/annot-shot.mjs http://localhost:3001/note/<id> docs/spike-annot/dark-full.png  --full --dark --width=1440 --height=900
node scripts/annot-shot.mjs http://localhost:3001/note/<id> docs/spike-annot/zoom-marks.png --clip=330,196,790,300 --scale=2
node scripts/annot-shot.mjs http://localhost:3001/note/<id> docs/spike-annot/zoom-cross-inline.png --select=".ll-note-prose p:has(> mark strong)" --pad=26 --scale=3

# 4. 行矩形实测(Δw / 笔迹包围盒)
node scripts/annot-measure.mjs http://localhost:3001/note/<id> 6000 --width=1440

# 5. 控制台 / hydration
node scripts/console-check.mjs http://localhost:3001/note/<id> 10000
```

---

## 8. 验收对照

| 标准 | 结果 |
|---|---|
| `pnpm build` 通过 | ✅(Turbopack,6 个静态页,`/note/[uid]` 是 PPR) |
| `pnpm lint` 通过 | ✅(0 error / 0 warning) |
| `/note/[uid]` 打开真实笔记 | ✅ `memos/XpejKGENLpkRie4LJiBZtn` |
| 同时含 highlight / circle / `<s>` 的 memo 渲染出笔迹 | ✅(另加 underline / scribble) |
| 控制台 0 error / warn | ✅ |
| 中文批注位置正确 | ✅ 基线误差 0px;高亮带 y 229–246 vs 字形 y 230–245 |
| 跨行内元素不溢出 | ✅ Δw ≤ 0.1px;`zoom-cross-inline.png` |
| 截图(浅色 + 深色 + 特写) | ✅ 4 张 |
| FINDINGS 回答三条风险 | ✅ 本文 |
