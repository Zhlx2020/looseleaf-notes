# Phase 20 FINDINGS —— 渲染收尾(图片上限 / 内联标签 / 分享图对齐)

日期:2026-12-01 · 分支:`feature/p20` · worktree:`app-p20` · dev server:**3025**(未合并)

三条全部完成。`pnpm build` 通过,`pnpm lint` 0 error(仅 scripts/ 里 3 条既有 warning)。
浏览器实测:控制台 **0 error / 0 hydration 警告**(详情页、编辑器预览、分享图生成三条路径)。

---

## 1. 图片尺寸锚定

任务书:正文图统一上限约 28rem、宽度铺列、aspect-ratio 占位防跳动;超大图缩进上限内,
lightbox 已负责看大图。

改动只在 `src/components/annotation/render-extra.tsx` 的 `img` 映射层,`polaroid.tsx` 未动。

| 项 | 改前(Phase 13b) | 改后(Phase 20) |
|---|---|---|
| 照片窗尺寸 | `aspect-ratio:auto`,高度由图片自然尺寸决定 | `aspect-[4/3]` 先占位;`max-h-[28rem]` 封顶 |
| 图片缩放 | `size-full`,竖图按自然高溢出、被 `overflow-hidden` 裁掉 | 绝对定位铺满照片窗 + `object-contain`,在 448px 上限内等比缩放 |
| 列宽 | 宝丽来白框铺满正文列(660px),照片窗随比例变化 | 白框与照片窗都铺满列宽;空出的部分露出照片窗纸底 |
| 布局跳动 | 图片加载前高度 0,加载后整页下推 | 4:3 占位先占住 448px(窄屏按比例),加载后不再大幅跳动 |

实现要点:

- `max-h-[28rem]` = 448px,正好是任务书的「约 28rem」。
- 为什么用 inline style 设 `height:100%`:`note.css` 的 `.ll-note-prose img { height:auto }`
  与 vendored 组件的 `[&_img]:size-full` 同特异性且后加载,会把 `height:100%` 压回 auto;
  实测竖图 img 盒高 1760px、被裁成 448px。inline style 拿回确定高度后,img 盒 = 448px,
  `object-contain` 才真正生效。
- 点击区域仍是整个照片窗(`ImageLightbox` 触发器 `absolute inset-0`),lightbox 不变。

实测(1440 视口,正文列 660px):

| 图片 | 自然尺寸 | 照片窗 | `img` 盒 | `object-fit` |
|---|---|---|---|---|
| 竖图 | 600 × 1600 | 660 × 448 | 660 × 448 | contain |
| 横图 | 1600 × 600 | 660 × 448 | 660 × 448 | contain |

截图:`shots/2a-image-tall.png`、`shots/2b-image-wide.png`。

---

## 2. 正文内联 `#标签` 样式化

新增 rehype 插件 `src/lib/markdown/tags.ts`,挂在
`rehype-sanitize` 之后、`rehype-annotate` 之前(见 `note-content.tsx`)。

- 产出普通 `<a href="/?tag=…" data-tag="…">#标签</a>`,**不新增 CSS** ——
  详情页与编辑器预览都在 `.ll-note-prose` 里,自动命中既有的 `.ll-note-prose a` 规则
  (ll-link 蓝 `#2c4f9e` / 700 / 1.5px 下划线 / offset 0.28em)。
- 与详情页顶部标签行(`.ll-note-tags a`)**同一条 CSS 规则**,所以两处完全同款;
  点击回首页按该标签筛选,对齐 Memos 原生标签语义。
- 边界:跳过 `a` / `code` / `pre` 子树;`#` 必须在词首(行首/空白/左括号/引号/中文标点后),
  `C#`、`foo#bar` 不会被误伤;标签字符支持中英文、数字、`_`、`-`、层级标签 `/`。

实测(详情页 + 编辑器「阅读」tab 两处):

| 项 | 顶部标签行 | 正文内联标签 | 编辑器预览 |
|---|---|---|---|
| 数量 | 2 | 2 | 2 |
| 文案 / href | `#排版` → `/?tag=%E6%8E%92%E7%89%88` | 同 | 同 |
| 颜色 | `rgb(44, 79, 158)` | 同 | 同 |
| 字重 | 700 | 同 | 同 |
| 下划线 | 1.5px | 同 | 同 |

截图:`shots/1-inline-tag-chip.png`、`shots/3-editor-preview-tag.png`。

---

## 3. 分享图与屏幕渲染对齐(以屏幕为准)

核对 `src/lib/share/**` 与屏幕 `NoteContent` + `note.css` + Paper/组件样式后,逐项对齐。
**画布基准改为屏幕纸面**:`max-w-3xl` 768px、`sm:px-10` 40px、`sm:py-11` 44px,
正文列 688px。

### 差异清单(before → after)

| # | 项 | 改前(分享图) | 改后(对齐屏幕) |
|---|---|---|---|
| 1 | 画布 / 边距 | 720px 宽,PAD 56 | **768px** 宽,左右 40 / 上下 44,正文列 688 |
| 2 | 标题字号 / 颜色 | 27px、`--ll-ink`(棕黑) | **37.6px(2.35rem)、`--ll-ink-you`(蓝)** |
| 3 | 标题装饰 | 标题下一条手绘波浪线 | **去掉**(屏幕 Phase 13b B4 已删);改为**马克笔黄垫底**,每行一块 |
| 4 | 正文 | 17px / 1.8 | **16.32px(1.02rem)/ 1.85** |
| 5 | 子标题 | h1/h2=21、h3+=17、字重 400 | **h1 24 / h2 25.6 / h3 20.8 / h4-h6 16.32**,字重 **600**,行高 1.7 |
| 6 | 段间距 | 12px | 按 note.css em 值折算(正文段 17、标题前 1.7em、标题后 0.55em) |
| 7 | 粗体 | 700、正文色 | **600、`--ll-ink`**(屏幕 `.ll-note-prose strong`) |
| 8 | 行内代码 | 仅换等宽字体 | 换等宽 + **pencil-mark 14% 圆角底** |
| 9 | 标签行 | 无 | **标题下新增 `#标签` 行**:ll-link 蓝、700、1.5px 下划线、16px 间距、自动折行 |
| 10 | 正文内联标签 / 链接 | 原样文字 | **ll-link 蓝 + 下划线**(标签与 `[文字](url)` 都走同一路径) |
| 11 | 列表要点 | 文字 `•` / `1.` | **手绘圆点(ul)/ 手绘对勾(ol)**,与屏幕 Phase 13b 一致 |
| 12 | 分割线 `---` | 字面 `---` | **手绘虚线**(dashed path) |
| 13 | 图片 | 原样 `![alt](url)` 源码 | **宝丽来式白框 + 448px 上限 + 等比 contain**;图片 fetch 成 data URL 内联进 SVG |
| 14 | 代码块 | 纸底等宽文字 | **深色圆角块 + 语言头行 + 虚线分隔 + 13.5px/1.7 等宽代码** |
| 15 | 引用 | 普通段落 | **缩进 40px + 铅笔色文字 + 开引号字形**(屏幕 Quote 的近似形态) |
| 16 | 页脚 | `YYYY-MM-DD` + 右侧「活页纸」 | **「时间 · N 字」左对齐**,上方一条铅笔线;字数口径与详情页一致 |
| 17 | 纸纹 | 只叠 `fibre` | **`fibre + relief + cloud`**(屏幕 `stock="paper"` 的 cold tooth 三层) |

### 已知未完全对齐(明确记录,不是遗漏)

| 项 | 状态 | 原因 / 取舍 |
|---|---|---|
| GFM 表格 | 未渲染成表格 | 分享图是自研 SVG 排版引擎,表格需要列宽分配 + 单元格合并;本轮未做,正文里会按普通文本行显示 |
| 代码语法高亮 | 只有单色浅字 | 屏幕 CodeBlock 的 tokenizer 在 `src/lib/code-highlight`;把 token 色映射进 SVG 是独立工作量,本轮只对齐「深色块 + 语言头 + 等宽」形态 |
| 引用笔迹 | 开引号字形近似 | 屏幕 Quote 是 ink 手绘引号;分享图用同色字形,不追求同一笔迹 |
| 超长代码行 | 会按空格折行 | 屏幕是横向滚动;SVG 静态图没有滚动,折行比溢出纸面更可读 |
| 跨域图片 | 降级为说明文字 | SVG 作为 `<img>` 光栅化时不能加载外部资源;同源相对路径与允许 CORS 的 https 图会内联,失败时不阻塞整张图 |
| PNG 体积 | ~4.7MB | 三层纸纹的噪点让 PNG 从 ~1MB 涨到 ~4.7MB;这是「纸纹与屏幕一致」的代价,后续可只在宽度 > 某阈值时才叠 relief |

### 实测

- 分享按钮真实点击生成 PNG(拦截 blob),`image/png`、逻辑尺寸 768 × 1743(2x 光栅化 1536 × 3486)。
- 屏幕与分享图同宽对照见 `shots/4-share-vs-screen.png`(左:详情页纸面裁切,右:分享图)。
- 代码块分享图见 `shots/5-share-code.png`(临时笔记,已删除)。
- 控制台 **0 error / 0 hydration 警告**。

---

## 截图(`docs/phase20/shots/`)

| 文件 | 内容 |
|---|---|
| `1-inline-tag-chip.png` | 详情页正文内联 `#排版` / `#手绘笔记`,蓝色下划线,与顶部标签行同款 |
| `2a-image-tall.png` | 600×1600 竖图:照片窗 660×448、等比 contain、不裁不溢出 |
| `2b-image-wide.png` | 1600×600 横图:同样 448px 上限 |
| `3-editor-preview-tag.png` | 编辑器「阅读」tab:内联标签同样是蓝色下划线链接 |
| `4-share-vs-screen.png` | 同宽对照:详情页纸面 vs 分享图(标题/正文/标签/图片/列表/引用/分割线/页脚) |
| `5-share-code.png` | 分享图代码块形态(深色块 + 语言头 + 等宽) |
| `screen-paper.png` / `share.png` | 对照两栏的原图 |

演示笔记与临时图片资源(`public/p20-*.svg`)已删除;截图脚本
`scripts/seed-phase20.mjs` + `scripts/shot-phase20.mjs` 可重建同款数据。

---

## 文件所有权自查

只改了任务书允许的文件:

- `src/components/annotation/render-extra.tsx`(图片上限)
- `src/components/annotation/note-content.tsx`(接入 hashtag 插件)
- `src/lib/markdown/tags.ts`(新增,内联标签)
- `src/lib/share/index.ts` / `layout.ts` / `parse.ts` / `render.ts`(分享图对齐)

新增验证脚本:`scripts/seed-phase20.mjs`、`scripts/shot-phase20.mjs`。
**未改**:editor、note 页、note.css、shelf、timeline、layout、CLAUDE.md,
以及 vendored `src/components/ui/**`、`src/lib/ink/**`。

STATUS: DONE
