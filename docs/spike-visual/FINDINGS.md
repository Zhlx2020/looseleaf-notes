# 手绘风视觉验证 spike —— 结论

> 日期:2026-11-30
> 页面:`/spike`(`src/app/spike/page.tsx` + `spike-board.tsx`)
> 环境:Windows 10 Pro / Chrome 158.0.8127.38(headless)/ Next.js 16.4.6(Turbopack)/ React 19.3.0
> 截图:1440 宽,`chrome --headless=new --virtual-time-budget=25000 --screenshot`
> 控制台:零依赖 CDP 脚本 `scripts/spike-console.mjs`(监听 `Runtime.consoleAPICalled` / `Runtime.exceptionThrown` / `Network.*`),不依赖页面内探针
> 页面内另有 console 探针与字体探针(截图里可见),仅作辅助

---

## 总览

**手绘风是成立的。** 纸面外壳(纸纹、撕边、卷角、胶带、回形针/图钉/订书钉/长尾夹、手绘横线)、中文正文上的五种批注(高亮/下划线/圈注/删除线/涂鸦)、贴纸(带 peel)、按钮全部在真实浏览器里渲染出来,且位置基本正确。**浏览器控制台零报错、零警告、零 hydration mismatch。** 主要代价是:Kevin Sans 字体是运行期外网依赖;深色底需要手工覆盖一整组 `--ll-*` 变量。

| 问题 | 结论 |
|---|---|
| 纸面外壳手绘描边/胶带/卷角画出来了吗 | ✅ 画出来了(注意:默认 `edge="cut"` 不画外轮廓,设计如此) |
| 中文批注位置对不对 | ✅ 正确,未发现压字/明显偏移;跨行高亮按行正确分片 |
| hydration 警告 | ✅ 没有(CDP 全量 console:0 error / 0 warn / 0 exception) |
| 字体加载 | ✅ 成功(Kevin Sans / Kevin Sans Hand 均 `loaded`);但这是运行期外网依赖 |
| Next 16 App Router 报错 | ✅ 无;`pnpm build` 通过,`/spike` 静态预渲染 |
| 深色背景 | ⚠️ 能出效果,但必须手工覆盖 ~25 个 `--ll-*` 变量;默认变量集是按浅色纸设计的 |

---

## 1. 纸面外壳的手绘描边、胶带、卷角,画出来了吗?

**画出来了。看截图:**

- `detail-shells.png` —— 8 张纸的矩阵
- `zoom-curl.png` —— pad 右下角卷角近距
- `zoom-torn-deckle.png` —— torn / deckle 边缘近距

逐项观察:

| 能力 | 观察结果 |
|---|---|
| 纸纹(stock) | ✅ paper / pad / dot-grid(点阵)/ kraft(牛皮纸)/ index-card(红线+蓝线)纹理都可辨认 |
| 手绘撕边(edge) | ✅ `edge="torn"` 四边是不规则纸纤维状撕边;`edge="deckle"` 毛边清晰;`pad` 自带顶部撕边 |
| 卷角(curl) | ✅ pad 右下角向上卷起,卷起处露出下方阴影,形态自然 |
| 胶带(tape) | ✅ `tape="both"` / `"corner"` / `"top"` 都画了;7 种 `tapeKind` 全部渲染且可区分(masking 半透明白、washi-dots 粉底白点、washi-stripes 橙斜纹、washi-zigzag 绿锯齿、washi-gingham 蓝格、kraft 牛皮、clear 近乎透明)—— 见 `detail-tapes.png` |
| 回形针/图钉/订书钉/长尾夹 | ✅ 四种 fastener 全部画出,且正确地压在纸边上方(clip 在右上、pin 在顶中、staple 在左上、binder-clip 在顶中) |
| 横线(rules) | ✅ `rules="ruled-hand"` 是手绘蓝线 + 红色页边线;`pad`/`index-card` 自带横线;文字落在线上,未见横线穿字 |
| 阴影 / 歪斜 | ✅ 纸面有投影,纸张有 0.5°–1.6° 的轻微歪斜,seed 不同则歪斜方向不同 |

**一个必须记录的"设计事实":** 默认 `stock="paper"` 的 `edge` 是 `"cut"`,Looseleaf 不会为它绘制手绘外轮廓——只有纸纹 + 阴影 + 轻微歪斜(`paper.tsx` 里 `drawn = !isCutEdge(requested) || (curl && !calm)`)。所以"默认纸"看起来是干净矩形。要手绘轮廓,需显式 `edge="torn" / "deckle" / "crimp" / "zig" / "perf" / "scallop"`,或加 `curl`。这不是 bug,但排 UI 时要知道。

---

## 2. 中文正文里的高亮/下划线/圈注位置对不对?

**位置对,没有发现压字或明显垂直偏移。看 `detail-marks.png` 与近距图 `zoom-ruled-body.png`。**

测试文案 ≥150 字,五种批注各包一段,正文 `font-family` 为系统中文字体栈(`-apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", ...`),`line-height: 1.85`,正文本身无任何手绘。分别放在 `rules="ruled-hand"` 的纸和纯纸上各渲染一遍对照。

| 批注 | 观察 |
|---|---|
| `Highlight`(黄) | ✅ 黄色马克笔在文字**后面**,覆盖字身高度,没有盖住字形;笔迹两端是手绘的不齐边。**跨行时按行分片**:被包住的短语跨越换行,两行都各自出现黄色带(依赖 `mergeLineRects` + 逐行 rect,工作正常) |
| `Underline`(红 wavy) | ✅ 位于基线下方,不压字,波浪线是手绘的 |
| `Circled`(蓝 circle) | ✅ 椭圆圈住整段短语,首尾略有重叠——正是手绘圈的形态;垂直方向以文字行为中心 |
| `Strike`(红 single) | ✅ 红线从字身中部穿过 |
| `Scribble`(pencil) | ✅ 铅笔涂鸦覆盖文字,呈"涂掉"效果 |
| 行高 | ✅ 批注不撑乱行高;带批注的段落与不带批注的段落行距一致 |
| 两版对照 | ✅ 横线纸 / 纯纸上批注位置一致,横线没有干扰测量 |

关于 CLAUDE.md §5.3 的"字体度量偏移"风险:在 **Microsoft YaHei 16px / line-height 1.85** 下,肉眼与截图都未观察到整体上移/下移或压字。`useMarkInk` 的 `fontRatios` 用 canvas 量拉丁字形,中文 fallback 后仍能得到合理的行盒高度。**但这是"未观察到问题",不是"证明没有"** —— 不同字号、不同中文字体(苹方/思源/雅黑)下仍可能有 1–2px 级偏差,Phase 3 应逐条截图校准。

---

## 3. 浏览器控制台有 hydration 警告吗?

**没有。完整控制台原文如下(CDP 直采,`scripts/spike-console.mjs`):**

```json
{
  "consoleMessages": [
    {
      "type": "info",
      "text": "%cDownload the React DevTools for a better development experience: https://react.dev/link/react-devtools font-weight:bold"
    },
    {
      "type": "log",
      "text": "[HMR] connected"
    }
  ],
  "exceptions": [],
  "failedRequests": []
}
```

除了 React DevTools 的提示和 HMR 连接日志,**没有任何 error / warn / exception,没有任何失败请求**。页面内 console 探针(截图页尾可见)也只记录到 1 条自检消息(用于证明探针管道本身有效),0 条真实报错。

为什么没有 mismatch(与源码推断一致,并已被实测验证):

- SSR 输出里 `data-ink="highlight|underline|circled|strike|scribble"` 的 SVG 数量 = **0**,`data-ink="sheet"` = **0**(实测 SSR HTML)。
- 客户端**首次**渲染时 `measured` / `box` 都还是 `null`,同样输出 0 个 SVG → 与 SSR 一致,hydration 不报错。
- 之后 `ResizeObserver` / 字体加载完成 / `MutationObserver` 触发测量,`setState` 才补上 SVG —— 这是 **post-hydration 的普通状态更新**,不是 hydration mismatch。
- 客户端稳定后:ink SVG 共 54 个,其中批注 SVG 18 个、sheet SVG 8 个、sticker SVG 8 个、tape 11 个,`data-ink-ready` 宿主 27 个。

`suppressHydrationWarning` 虽然只加在 `<g>` 上,但实测**没有**产生 mismatch。

---

## 4. 字体加载成功了吗?

**成功了,但它是运行期外网依赖。** 证据(`detail-font-probe.png` + CDP 探针):

- 页面运行期注入了 `<link rel="stylesheet" data-ll-fonts href="https://kevintngo.github.io/looseleaf/fonts/kevin-sans.css">`。
- `document.fonts` 中:`Kevin Sans: loaded`、`Kevin Sans Hand: loaded`(各 2 个 FontFace)。
- 网络面板无失败请求。
- `body` 的计算字体:`"Kevin Sans Hand", "Kevin Sans", "Bradley Hand", cursive`(globals.css 的 `--font-hand`)。

**注意一个坑:** `document.fonts.check('16px "Kevin Sans"')` **不可靠** —— 对完全未注册的字体族它也会返回 `true`。页面内字体探针第一版用了它,结果在"字体其实还没加载完"和"字体被阻断"两种情况下都显示 `true`。正确判据是遍历 `document.fonts` 看 FontFace 的 `status`。CDP 探针用的是后者。

**失败对照实验**(`scripts/spike-fontblock.mjs`,CDP `Network.setBlockedURLs(["*kevintngo.github.io*"])` 模拟离线/被墙):

- 结果:请求被拦截(`blockedReason: "inspector"`),`Kevin Sans` 的 FontFace 列表为空。
- 截图 `font-blocked-buttons.png`:页面**完全正常渲染**。按钮边框、纸面、胶带、贴纸、批注都不受影响(它们是 SVG 路径,与字体无关)。
- 中文完全不受影响:正文本来就用系统中文字体栈;按钮中文文案本来也会 fallback 到系统字体。
- 真正退化的只有 `--font-hand` 下的**拉丁字形**(按钮里的英文/数字、手写风标题的拉丁部分)会掉到 `Bradley Hand`/`cursive`。

**结论:** Kevin Sans 加载失败不会破坏页面,只是拉丁手写文案失去手绘感。但它是运行期外网依赖(CLAUDE.md P3),离线部署时这部分视觉会丢,建议后续自托管字体文件或干脆禁掉注入(中文用不上它)。

---

## 5. 页面在 Next 16 的 App Router 下有没有报错?

**没有。** `pnpm dev --port 3200` 下页面 200,终端无 error/warn;`pnpm build` 通过,`/spike` 被标记为 `○ (Static)` 预渲染。

唯一踩到的是 CLAUDE.md 的已知问题 **P2**:

- 首次 `pnpm build` **失败**,报错原文(节选):

```
Error: next/font: error:
Failed to fetch Geist from Google Fonts.
If you are offline or behind a proxy, self-host the font with next/font/local, or set HTTP_PROXY/HTTPS_PROXY so Next.js can reach fonts.googleapis.com.
Import trace:
  Server Component: [next]/internal/font/google/geist_a71539c9.module.css
  ./src/app/layout.tsx
(Geist Mono、IBM Plex Mono 同样三条)
```

- 按任务约定("构建因字体下载失败就改用系统字体栈"),已把 `src/app/layout.tsx` 里的 `next/font/google` 三处引用移除,改由 `globals.css` 的 `--font-hand` / 系统字体栈接管。改动后 `pnpm build` 通过,dev 终端也不再出现字体下载警告。
- 这是**工作树里的临时改动,未提交**,与 Phase 1 的 P2 修复是同一件事。

其他 Next 16 注意点:没有用 `force-dynamic`(与 `cacheComponents` 不冲突);页面无动态参数,未用到 `PageProps` 泛型;`InkProvider` 与所有 Looseleaf 组件都是 client component,作为 server page 的子树正常工作。

---

## 6. 手绘效果在深色背景上会怎样?

**结论:能出效果,但 ink 引擎默认按浅色纸设计,深色底必须手工覆盖一整组 `--ll-*` 变量;不做覆盖,深色描边会淹没在深色底里。** 见 `dark.png`。

做法:在一个深色容器上 inline 覆盖约 25 个变量(`spike-board.tsx` 的 `darkVars`),**没有**改 `globals.css`、没有改 vendored 源码。关键覆盖:

```ts
"--ll-paper": "#4a443c", "--ll-slip": "#544d44", "--ll-card": "#54493a",
"--ll-ink": "#efe8da", "--ll-ink-soft": "#ddd4c5", "--ll-pencil-mark": "#8a8375",
"--ll-hi": "#c9ad1e", "--ll-shade": "12 10 8", "--ll-blend": "normal",
```

逐项观察:

| 项 | 深色底表现 |
|---|---|
| 纸面 | ✅ 深色纸纹、手绘撕边、卷角都还在;描边颜色跟随 `--ll-ink`,覆盖成浅色后清晰可见 |
| 中文正文 | ✅ 白字清晰,可读性好 |
| 高亮 | ✅ 位置/形状正常;深色主题下需要重新选色(本次把 `--ll-hi` 压暗为 `#c9ad1e` 以协调;默认亮黄 `#f8dc4c` 未单独截图对比) |
| 下划线 / 圈注 / 删除线 | ✅ 覆盖 `--ll-ink` 为浅色后清晰可见。(未覆盖时的表现是推断:`--ll-ink` 默认 `#2a2420`,深色描边叠在深底上应当不可见,未单独截图验证) |
| 手绘横线(rules) | ⚠️ 横线层用 `mix-blend-mode: var(--ll-blend)`(默认 `multiply`)。本次把它改为 `normal` 后蓝线清晰;默认 multiply 在深色纸上的表现是推断会压暗,未单独截图对比 |
| 阴影 | ⚠️ 阴影色由 `--ll-shade` 决定。本次改成深色 `12 10 8`,阴影在深底上很克制;默认棕黑阴影在深底上会发亮/发脏,属推断,未单独截图对比 |
| 胶带 | ✅ masking 半透明胶带在深底上很淡但可辨认;washi 系列没问题 |
| 贴纸投影 | ⚠️ 深色投影叠在深色底上几乎不可见(sticker 自带 drop-shadow),贴纸本体没问题 |

**重要提醒:** `globals.css` 里的 `.dark` 类**只改 shadcn token,不改 `--ll-*`**。也就是说,如果将来"顺手"加个 `.dark` 类,纸仍然是浅色纸 —— 这其实符合"纸"的隐喻(暗环境里的纸还是亮的),但如果产品真要做"深色纸",需要一套独立的 `--ll-*` 深色变量集,并在 Phase 5 打磨时定。深色不是加一个 class 就能完成的。

---

## 附带发现

1. **`--font-sans` 自引用**(已知问题的实测确认):`globals.css` 里 `--font-sans: var(--font-sans)`,是无效自引用。本页没依赖它,所以没暴露;但正文若直接继承 `body` 的 `--font-hand`(Kevin Sans Hand),中文 fallback 不可控。**正文必须显式设系统中文字体栈**(本 spike 就是这么做的)。
2. **`--font-mono` 在移除 next/font 后为 undefined**:`globals.css` 的 `--font-mono: var(--font-geist-mono)` 指向已移除的变量,`code/kbd/pre` 会退化到浏览器默认等宽。spike 不涉及,记录给 Phase 1 一并处理。
3. **按钮的中文确实是"手绘壳 + 系统字"**:按钮边框是手绘 SVG,文案是 `font-hand` → 中文 fallback 系统字体。视觉上能看出一点割裂,但按钮只有 2–4 个字,影响小。宪法 §3.2-1 的预判成立。
4. **纸纹是自包含的**:`textures.generated.ts` 里全是 data-URI PNG,纸纹/颗粒不依赖外网,只有 Kevin Sans 字体 CSS 依赖外网。
5. **lint**:本次新增/修改的文件(`src/app/spike/*`、`scripts/*`、`layout.tsx`)lint 0 问题。全仓 `pnpm lint` 仍有 10 errors / 11 warnings,**全部来自禁止修改的 vendored 源码**(`src/components/ui/*`、`src/lib/ink/*`、`src/hooks/use-mark-ink.tsx`),按约束未动。

---

## 截图清单(`docs/spike-visual/`)

| 文件 | 内容 |
|---|---|
| `light-full.png` | 浅色整页(1440×4700),含全部 6 个区块 |
| `dark.png` | 深色底实验区 |
| `detail-shells.png` | 纸面外壳矩阵(8 张纸) |
| `detail-marks.png` | 中文正文 + 五种批注,横线纸 / 纯纸两版 |
| `zoom-ruled-body.png` | 横线纸上的批注近距(看压字/偏移) |
| `zoom-curl.png` | pad 卷角近距 |
| `zoom-torn-deckle.png` | torn / deckle 边缘近距 |
| `detail-stickers.png` | 贴纸(peel)+ 涂鸦 |
| `detail-buttons.png` | 四种按钮 |
| `detail-tapes.png` | 7 种胶带 |
| `detail-font-probe.png` | 页头字体探针 |
| `font-blocked-buttons.png` | 阻断 Kevin Sans 后的 fallback 对照 |

## 复现

```bash
pnpm dev --port 3200
# 截图(示例)
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --disable-gpu \
  --window-size=1440,4700 --hide-scrollbars --virtual-time-budget=25000 \
  --screenshot=docs/spike-visual/light-full.png http://localhost:3200/spike
# 真实 console(CDP)
node scripts/spike-console.mjs http://localhost:3200/spike
# 字体失败对照
node scripts/spike-fontblock.mjs http://localhost:3200/spike docs/spike-visual/font-blocked-buttons.png
```

## 工作树改动(均未提交)

- 新增 `src/app/spike/page.tsx`、`src/app/spike/spike-board.tsx`
- 新增 `scripts/spike-console.mjs`、`scripts/spike-fontblock.mjs`
- 修改 `src/app/layout.tsx`(移除 `next/font/google`,改用系统字体栈 —— 即 P2)
- 新增 `docs/spike-visual/*`
- **未修改** `src/lib/ink/**` 与 `src/components/ui/**`
