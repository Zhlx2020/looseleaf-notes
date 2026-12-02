# Phase 31 FINDINGS —— 详情页左栏信息化 + TOC 归位

日期:2026-12-01 · 分支:`feature/p31` · worktree:`app-p31` · dev:**3036**(未合并)

> 用户澄清:左侧留白不是用来放 TOC 的。TOC 回到官方右侧位置,左栏放**实质内容**
> (这一页的元信息 + 同一册最近三条),并修掉左置 TOC 的「黑色方块边框」。

**结果**:`pnpm build` / `pnpm lint`(0 error)通过;CDP 验收 **23/23** 通过;
控制台 0 error、0 hydration 警告。

---

## 1. 交付内容

| 位置 | 内容 |
|---|---|
| `src/components/note/note-meta-rail.tsx`(新增) | 左信息纸卡:元信息 + 同一册最近 3 条 + 回形针;`loadSameBookNotes` 服务端取数 |
| `src/components/note/toc.tsx` | TOC 回到右侧(`left-full ms-6`);sticky 收进紧贴纸面的包裹层,Paper 改回静态(对齐官方 `kit/Page.tsx`) |
| `src/app/note/[uid]/page.tsx` | 挂载信息栏;`loadAdjacent` / `loadBooks` / 同一册三条 **并行取**;分册名与 spaceId 复用 |
| `src/app/note/note.css` | **未改**:信息栏全部用 Tailwind utility,不需要新 CSS |
| `scripts/verify-phase31.mjs` | 23 项 CDP 验收 + 截图 |
| `scripts/seed-phase31.mjs` | 验收用 `#p31demo` 演示数据(可 `--clean` 一键删除) |

未触碰:editor、render-extra、shelf、timeline、layout、`CLAUDE.md`、`src/components/ui/**`、
`src/lib/ink/**`。

### 1.1 左信息栏

- **位置**:`absolute top-0 right-full me-6 hidden h-full w-52 xl:block` —— 与右侧 TOC
  (`absolute top-0 left-full ms-6`)完全对称;两张纸签都只占桌面留白,正文纸仍居中。
- **纸**:`Paper stock="slip" rules="none" tilt={false}`,与 TOC 同一种 slip 纸;
  平贴、不旋转,`sticky top-24` 跟随滚动。
- **元信息**(正文层字体,不做手绘):写于(绝对时间)/ 字数 / 分册 / 标签。
  时间、字数走 `ll-num`;分册与标签是可点链接,分别回到 `/?view=<id|loose>` 与 `/?tag=<tag>`。
- **同一册**:`parent == null && space == 'spaces/<uuid>'`(散页用 `space == null`),
  `create_time desc`,多拉 5 条、剔掉当前篇、取 3 条(标题 + 日期,点击进 `/note/<id>`)。
  失败返回空数组,不阻塞正文。
- **装饰**:一枚回形针(`Fastener kind="clip"`,与时间线 scrap 卡同一笔迹体系)。
  全屏固定件计数:正文纸胶带 1 + TOC 角胶带 1 + 回形针 1 = **3**,在风格宪法 §3.3
  「每屏 2–3 个」的上限内;信息栏自身只有 1 件。

### 1.2 与旧布局规格的关系

CLAUDE.md §3.11 曾写「信息层次只保留 标题/摘要/时间/状态贴纸,不要加标签、字数、侧栏」。
那是**笔记纸自身的层级**;本轮按用户明确要求,把元信息放在**纸外的桌面侧栏**,
正文纸内部仍是标题 / 正文 / 时间 / 状态四项,没有新增纸内层级。两者不冲突。

---

## 2. 「黑色方块边框」排查(任务书指定)

### 2.1 结论

**当前渲染层不存在这个框。** 逐层拆解后,「黑色方块边框」是 **2880px 截图被查看器
缩放到屏幕宽度时的重采样暗晕(ringing)**:薄荷绿桌面与纸白之间的高对比边界在缩放后
产生 1–2px 暗线;同样的暗线也出现在同图的大纸边缘上,只是小卡片更容易被读成「框」。
产品 DOM/CSS 中没有任何规则会画出用户描述的那种贴边矩形。

### 2.2 证据(逐条可复现)

| # | 检查 | 结果 |
|---|---|---|
| 1 | TOC 容器 → `nav[data-slot=paper]` → 所有后代的计算样式 | `border-width: 0`、`outline-style: none`、`box-shadow: none`;无任何 border/outline 节点 |
| 2 | SSR HTML(断开 JS 也能看) | `<nav data-slot="paper" data-stock="slip" data-edge="cut" class="ll-paper …">`,无 inline border/outline,无 `data-ink-host` |
| 3 | Paper 为什么没有 ink 描边 | `stock="slip"` 的 `edge` 是 `cut` → `isCutEdge() === true` → `drawn = false`(`paper.tsx:84-90`、`edges.ts:19`),**整张纸走 CSS 回退**(`.ll-paper::before` 背景 + slip 软阴影),不渲染 ink sheet SVG,也就不存在「描边笔迹」 |
| 4 | p25 原图像素采样(2880×2400) | TOC 纸边一圈没有任何亮度 <120 的像素(深色像素只落在文字包围盒 232–554 × 236–455);对比拉伸后只剩纸纹与纸自身的软阴影 |
| 5 | 分层关闭截图 | 分别关闭 `svg[data-ink]` / `paper-face` / `paper-shadow` / `tilt`,纸边一致,没有额外矩形 |
| 6 | 三种渲染路径 | DPR2 headless(SwiftShader)、DPR1 headless、headful GPU(AMD Radeon 780M / D3D11)均无框 |

证据图:`docs/phase31/shots/0-black-frame-evidence.png`
(左 = 原图像素裁剪(最近邻放大),纸内无矩形;右 = 同一区域的亮度 ×3 拉伸,
只剩纸自身的边界与阴影,没有第二条内框线)。

### 2.3 仍然改了什么(消除「被拉伸的 outline」这一类隐患)

任务书怀疑「Paper/ink 边框或 focus outline 被拉伸」。系统里确实存在三条会画
矩形的规则,但都不作用于这张纸:

- `[data-ink-host]:not([data-ink-ready])` 的 1.5px 铅笔描边兜底(`globals.css:976-982`)——
  TOC 内没有任何 ink host;
- `:focus-visible` 的 2px 蓝框(`globals.css:984-986`)—— 只在键盘聚焦时出现,
  已验证聚焦链接/纸面时是蓝色、且只围住焦点元素;
- `forced-colors` 下的 `.ll-paper { outline: 1px solid CanvasText }`(`globals.css:1242-1245`)——
  仅在高对比模式下生效。

尽管如此,Phase 25 把 `sticky` 直接放在 `Paper` 上,纸签在一个 **1208px 高的满栏容器**
里自己 sticky。一旦上述任一描边(或 devtools/high-contrast)命中这一层,它会被拉伸成
整栏高的矩形——这正是「focus outline 被拉伸」的形态。本轮按官方 `kit/Page.tsx` 的结构
改回:**sticky 由紧贴纸面的包裹层承担,Paper 静态**。现在任何框都只能围住纸本身(208×188),
不可能再出现满栏矩形。

验收脚本同时新增断言:**两侧纸签内部零 border / 零 outline / 零未就绪 ink-host**,
并成为持续回归项。

### 2.4 如何复核

1. 在 1440×1200、100% 缩放打开 `/note/<id>`;
2. DevTools 选中 `[data-slot="docs-toc"]` 与其 `nav`,看 computed 的 border / outline 全为 0/none;
3. 截图后在图片查看器里按 **1:1(100%)** 查看,不要用「适应窗口」——
   `docs/phase31/shots/` 的主截图已改为 **1440px 宽(DPR1)**,避免再次被缩放误读。

> 如实记录:本轮在 headless(SwiftShader / DPR1、DPR2)与 headful GPU 三种条件下都
> 无法复现实机黑框。如果用户在实际浏览器里仍能看到,需要补充浏览器版本、页面缩放、
> 系统 DPR 与实机截图,再按同一条件复现。

---

## 3. 验收(23/23)

`node scripts/verify-phase31.mjs`(dev 3036,1440×1200,真实鼠标事件):

```
PASS xl:右侧 TOC 可见
PASS xl:左信息栏可见
PASS xl:TOC 在纸右侧、间距 24            toc.left=1123 paper.right=1099
PASS xl:信息栏在纸左侧、间距 24          rail.right=307 paper.left=331
PASS xl:正文纸仍居中                     paperCenter=715 viewport=1440
PASS xl:左右对称                         leftGutter=99 rightGutter=99
PASS xl:无横向溢出
PASS xl:两侧纸签无 border/outline/未就绪 ink-host(无黑框)
PASS 信息栏含创建时间/字数/分册/标签
PASS 同一册列出 3 条相关笔记
PASS 点击相关笔记跳转(URL + 标题都换成目标篇)
PASS TOC 列出全部章节                    items=5
PASS TOC 锚点点击仍可用                  scrollY=522
PASS TOC 当前项高亮跟随                  active=信息从哪里来
PASS 滚动后左右纸签 sticky 跟随          scrollY=734 tocTop=96 railTop=96
PASS 1100:两侧纸签全隐
PASS 1100:正文纸仍居中 / 无横向溢出
PASS 375:两侧纸签全隐 / 无横向溢出 / 纸宽 333
PASS 无 console error
PASS 无 hydration 警告
```

### 截图 `docs/phase31/shots/`

| 文件 | 内容 |
|---|---|
| `0-black-frame-evidence.png` | 黑框排查证据:原图裁剪 vs 亮度拉伸 |
| `1-xl-left-rail-right-toc.png` | xl 全景:左信息栏 + 右 TOC 并存,正文居中 |
| `2-xl-right-toc.png` | 右侧纸签特写(官方 slip 形态,无框) |
| `3-xl-left-rail.png` | 左信息栏特写(回形针 / 元信息 / 同一册) |
| `4-related-click.png` | 点击「同一册」后跳到目标笔记,信息栏同步换成该篇 |
| `5-1100-both-hidden.png` | 1100px:两侧全隐,正文仍居中 |
| `6-375-narrow.png` | 375 窄屏:单栏纸面,无横向溢出 |
| `7-xl-sticky-scroll.png` | 滚动 734px:左右纸签仍贴在 `top-24` |

> 验收演示数据带 `#p31demo` 标签、位于「手绘笔记」分册,便于用户打开实机查看;
> `node scripts/seed-phase31.mjs --clean` 可一键删除。

---

## 4. 已知限制

1. 「同一册」固定 3 条,没有「更多」入口 —— 分册链接本身就是完整的入口,不再叠一层分页。
2. 同一分册不足 4 条时列表自然变短;只有当前一篇时显示一句空状态。
3. 分册名的来源是 `loadBooks()`;spaces 接口失败时回退显示「未命名分册」,
   相关笔记仍按 space id 正常读取。
4. 相关笔记日期用绝对 `YYYY-MM-DD`,不参与 `Date.now()` 相对时间,避免给详情页
   再添一个 PPR 不稳定值。
5. 小屏(<1280)不提供元信息/相关笔记 —— 按任务书「<1280 全隐」;窄屏阅读不受影响。

STATUS: DONE
