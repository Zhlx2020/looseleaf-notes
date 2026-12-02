# Phase 13b RENDER-FINDINGS —— 渲染层三条归一(用户实测)

日期:2026-12-01 · 分支:`feature/p13b` · worktree:`app-p13b` · dev server:3014(未合并)

三条渲染层归一全部完成。`node scripts/verify-render.mjs` **19/19 断言通过**
(真实 CDP 键鼠/滚动路径,含控制台 0 error / 0 hydration 警告),`pnpm build` 通过,
`pnpm lint` 0 error(仅 3 条既有脚本 warning,非本域文件)。

权威参照:`.tmp-ll-docs/Page.tsx`(官方 `TableOfContents` / `useActiveHeading` 源码)+
vendored `src/components/ui/separator.tsx`、`src/lib/ink/art-draw.ts`、`src/lib/ink/art/icons/marks.ts`。

---

## ① 详情页右侧 TOC 与官方不一致且无法锚定

### 改前
- TOC 是 `stock="index-card"` 的「便签纸 + 微倾斜 + 胶带」,链接文字是灰墨色(`text-ink-soft`);
- 当前项只是「加粗 + 墨色」,没有官方 `ll-swipe` 黄底;
- 当前项判定用 **IntersectionObserver** —— 目录项多、标题首尾都进视口时,active 被钉死在
  第一条,「跟随滚动」错乱;
- 整个 TOC `absolute` 挂在正文纸右侧,但外层高度只有 TOC 自身高,`sticky` 无从吸附。

### 改后(对齐官方 `Page.tsx` 的 `TableOfContents`)
| 项 | 官方 | 本项目 |
|---|---|---|
| 纸底 | `stock="slip"` + `tape="corner"` + `tilt={1}` | 同(去掉 index-card 便签形态) |
| 链接色 | `font-script text-xl text-ink-you`(蓝链) | 系统中文栈 + `text-sm text-ink-you`(§3.1:官方 font-script 是拉丁手写体,中文 fallback 割裂,只换字体族,色/黄底/加粗照官方) |
| 当前项 | `hover:ll-swipe` + `aria-[current=location]:ll-swipe` 黄底 + 加粗 + 墨色 | 同 |
| 当前项判定 | `useActiveHeading`:scroll/resize 驱动,取 `top <= 120` 的**最后一个**标题 | 同款实现(照官方源码,非 IntersectionObserver) |
| 点击 | `href="#id"` + 平滑滚动 | `scrollIntoView({behavior:"smooth"})` + `history.replaceState` 同步 hash + 立即 setActive |
| 吸附 | `dk-toc sticky top-24` | 同:`sticky top-24`;外层 `h-full` 撑到与正文纸等高,给 sticky 整篇吸附行程 |

**锚定修复**:之前锚点 id 与正文 h2/h3 id 一致(都是 `toc-<hash>`),点击能滚到,但
active 高亮用 IntersectionObserver 会乱跳 —— 用户反馈「无法锚定」的根因是**高亮不跟随 +
TOC 不吸顶**,两者都已修。实测:滚到「分割线」时 active =「分割线」(不再是第一条);
滚到底 TOC 仍贴住(top=96px = top-24 的 96px,在视口内)。

## ② 列表 ul/ol 要点符号换 ink 手绘圆点/对勾

### 改前
`ul` 用浏览器原生 `disc`、`ol` 用原生 `decimal`,要点符号是系统圆点/数字,
不是手绘;行距与官方不齐(要点符号挤在行内,与正文行高打架)。

### 改后
- `li` 走新客户端组件 `src/components/annotation/list-item.tsx`,在 `li` 前注入
  一个 `aria-hidden` 的 `.ll-list-bullet` 手绘符号:
  - **无序列表 → `Icon name="dot"`**(ink 手绘圆点);
  - **有序列表 → `Icon name="check"`**(ink 手绘对勾)。
- 有序/无序信息在**父元素 tagName**(`ul`/`ol`),react-markdown 不给 `li` 传该信息;
  `ListItem` 在 `useLayoutEffect` 里读 `parentElement.tagName === "OL"` 判定,SSR/首帧
  先按无序渲染(同构、零 mismatch),paint 前换对勾(无可见闪变)。
- 符号绝对定位到列表容器的左 padding 区(`inset-inline-start:-1.3em;top:0.62em`,
  对齐 18px/1.9 正文首行中线),**不吃正文行高**,行距与官方对齐。
- 复用的是 vendored ink 原语(`Icon` → `drawSkeleton` → `src/lib/ink/art/icons/marks.ts`
  的 `dot` / `check`),零新增 vendor、零改 ink 源码(§8.6)。
- GFM 任务列表 `- [ ]` 的 `li` 带 `task-list-item` class,已有 TaskCheckbox 手绘勾选框,
  这里跳过(不重复画要点),勾选框继续 flush-left。

## ③ Markdown 分割线 `---` 换 vendored Separator 手绘虚线

### 改前
`---` 渲染成浏览器 `<hr>`,是一条 `border-top: 1px solid var(--ll-line-soft)` 的系统细实线。

### 改后
- `hr` 映射到白名单 `Separator variant="dashed"`(vendored,`src/components/ui/separator.tsx`,
  虚线由 `src/lib/ink/recipes/separator-ink.ts` 的 `dashes()` 画出手绘铅笔虚线)。
- 种子取节点在源码里的起始偏移(`position.start.offset`,与 TaskCheckbox 同一手法):
  同一篇多条 `---` 形状各异、同一条刷新不变(§3.9 种子纪律)。
- **翻页区分隔线同步**:`note/pager.tsx` 已经用 `Separator variant="dashed" seed="pager-rule"`,
  与正文分割线同一套手绘虚线体系 —— 本次只是让正文 `---` 归一到同一组件,翻页区分隔线
  天然一致,无需改动 pager。

---

## 验证数据

`node scripts/verify-render.mjs` —— **19/19**:

- ① ×10:TOC slip 纸 / ll-link 蓝 / 胶带 / 滚过阈值当前项高亮 / 当前项 ll-swipe 黄底+墨色+加粗 /
  点击平滑滚动 / URL hash 同步 / active 跟随滚动 / sticky 吸附 / (控制台见下)
- ② ×4:ul/ol 原生符号已去(list-style:none)/ ul=dot / ol=check / 要点符号 aria-hidden
- ③ ×4:--- 渲染为 Separator / 虚线变体 / 带 ink 笔迹 / 无裸 `<hr>` 残留
- 控制台 0 error(除既有 Date.now() PPR 项)/ 0 hydration 警告

回归:`node scripts/verify-phase13b.mjs` **20/20 通过**(B1 lightbox / B2 pager / B3 每页 10 条 /
B4 H1 无重影无横线均无回归)。

## 截图

`docs/phase13b/shots/render/`:

| 目录 | 文件 | 内容 |
|---|---|---|
| `before/` | `toc-list-hr.png`、`toc-hover.png`、`toc-after-click.png`、`toc-active-follow.png`、`hr-close.png` | 改前:index-card TOC + 系统 disc/decimal + 细实线 hr |
| `after/` | 同名 5 张 + `toc-sticky.png` | 改后:slip TOC 蓝链 + 当前项黄底跟随、dot/check 手绘要点、手绘虚线 hr、TOC 滚到底仍贴住 |

## 文件所有权自查

只改了任务书允许的文件:
- `src/components/note/toc.tsx`(①)
- `src/components/annotation/render-extra.tsx` + 新增 `src/components/annotation/list-item.tsx`(②③)
- `src/app/note/note.css`(②③ 排版)
- `src/app/note/[uid]/page.tsx`(① TOC 挂载点)

新增脚本:`scripts/seed-render-note.mjs`(验收笔记种子,验后即删)、
`scripts/shot-render.mjs`(截图)、`scripts/verify-render.mjs`(验证)。
vendored `src/components/ui/**` 与 `src/lib/ink/**` **零改动**(复用的都是既有导出)。

## 偏差与观察

1. **有序列表用「对勾」而不是官方数字**:任务书明确「圆点/对勾」两态。官方 `dk-steps`
   (`InstallBox.tsx`)用 `marker:font-script marker:text-marker` 数字 —— 那是拉丁手写体,
   中文场景下数字才是被 §3.2-7 点名「禁止手绘」的对象。对勾是 ink 手绘、不是数字,
   与「禁止手绘数字」不冲突;且任务书明示两态,故未照搬官方数字序号。
2. **点击后立即 setActive**:官方 `TocLink` 只有 `href`,active 全靠下一次 scroll 测量回写;
   实测平滑滚动途中「旧项仍高亮」会有一瞬跳动,这里在 onClick 里同步 setActive,体验更稳,
   与官方 `useActiveHeading` 的「滚动回写」不冲突(下一次 scroll 会再次校正)。
3. **`aria-current="location"` 复用官方语义**:官方 TOC 用 `aria-current="location"`(不是 `page`),
   本实现照搬;`nav[aria-label]` 文案沿用本项目「本篇目录」(verify-toc.mjs 既有断言依赖),
   未照官方英文「On this page」—— 中文产品用中文标签,不影响语义。
4. **`list-item.tsx` 的 ordered 判定用 `useLayoutEffect`**:首帧 SSR 与客户端都按无序渲染,
   对勾在 paint 前换入,无闪变、无 hydration mismatch(已实测 0 warning)。
5. **`li` 要点符号不占 `.ll-note-prose li::marker`**:旧规则删掉,`list-style:none` 后
   原生 marker 不再出现;要点符号是真实 DOM 元素,不是 `::marker` 伪元素,故读屏能跳过
   (aria-hidden)而列表语义(ul/ol/li)完整保留。

STATUS: DONE
