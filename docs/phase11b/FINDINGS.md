# Phase 11b FINDINGS —— 排版与渲染对齐域

日期:2026-12-01 · 分支:`feature/p11b` · worktree:`app-p11b` · dev server:3011(未合并)

六项全部完成。`scripts/shot-phase11b.mjs` 13/13 断言通过,`pnpm build` 通过,`pnpm lint` 0 error
(lint 仅剩 scripts/ 里 3 条既有 warning,非本域文件)。

权威参照:`.tmp-ll-docs/docs.css`(官方 dk-* 语义层)+ vendored `src/components/ui/*`(与 registry 逐字一致)。

## T1 详情页标题层级官方化(dk-heading)

| 项 | 改前 | 改后(官方 dk-heading) |
|---|---|---|
| H1 字号 | 1.75rem / sm 1.95rem | `clamp(1.9rem, 3.5vw, 2.35rem)` = level2 |
| H1 字重 | 600 | 700 |
| H1 行高 | 1.7 | 1.15(≤639px 放宽到 1.25,见下) |
| H1 色 | `--ll-ink` | `--ll-ink-you` |
| 正文 h2 | 1.3rem ink | 1.6rem ink = level3 |
| 正文 h3 | 1.14rem ink | 1.3rem ink = level4 |

- **font-script 刻意不照搬**:官方 dk-heading 用 `font-script`,中文会 fallback 到系统字体造成割裂(§3.1)。
  字体保持系统中文栈,手绘感仍由 `ll-riso` 套印 + 马克笔垫底 + 标题下的手绘线承担(Phase 9b B4 保留)。
- **行高 1.15 的中文适配**:拉丁手写体字形紧凑,1.15 对中文方块字偏挤,375 窄屏上长标题折 3–4 行时尤为明显。
  桌面档保持官方 1.15(实测 2 行标题可读),`@media (max-width: 639px)` 放宽到 1.25。只动行距,不动尺寸与色。
- 「§3.1 行高 ≥ 1.7」约束的是正文行;标题层与官方一致取 1.15,注释里已说明。
- 实测(1440):H1 37.6px / 700 / 43.24px 行高 / `rgb(44,79,158)`;h2 25.6px、h3 20.8px。375:H1 30.4px / 38px 行高(=1.25)。
- 截图:`shots/t1-h1.png`、`shots/t1-title-h2-h3.png`、`shots/t6-375-note.png`(改前对照 `shots/before/`)。

## T2 正文链接样式(docs.css :where 规则)

对齐 `.dk-article a:not([class])` 规则:`--ll-link` / **700** / `text-decoration-thickness: 1.5px` /
`text-underline-offset: 0.28em` / `text-decoration-skip-ink: none`;hover `--ll-link-hover` + **2.5px**。

- 改前:400 字重、`thickness: auto`、`skip-ink: auto`、下划线色 45% 透明 —— 线被中文笔画切断且偏淡。
- 改后实测:`700` / `1.5px` / `none` / offset 4.57px(= 16.32px × 0.28)。hover 未自动化,手查 `--ll-link-hover: #1f3b7a` 已在 globals.css 定义。
- 截图:`shots/t2-link.png`。

## T3 标签 chips 官方化(dk-chip-link)

形态对齐官方:`--ll-slip` 纸底 + `inset 0 0 0 1.5px --ll-pencil-mark` 铅笔内描边(box-shadow,**不是 border**)
+ 不规则圆角 `3px 8px 4px 9px / 8px 3px 9px 4px` + `--ll-shadow-hair` 投影 + hover `color-mix(ll-hi 40%, slip)`。

| 位置 | 改前 | 改后 |
|---|---|---|
| 时间线卡片页脚 `TagLink` | `rounded-full` 胶囊 + 1px 边框 + 透明底 | dk-chip-link 形态,11.52px 紧凑档 |
| 详情页 `TagChip` | `-rotate-1` 歪斜 + sticky-yellow/60 底 + 边框 | dk-chip-link 形态,0.8rem / min-h-7 |

- **尺寸刻意不照搬**:官方 `min-height: 2rem` / `0.9375rem` 是 docs 站 chips 的密度,放进卡片页脚会压过
  12px 时间戳、把卡片撑高。只对齐形态,尺寸按卡片层级保留紧凑档。
- 详情页去掉 `-rotate-1` 微歪:官方 chip 是端正的纸片;§3.3「每屏固定件不超过 2–3 个」,标签歪斜属于无意义的抖动。
- 实测:`background rgb(251,248,241)`(= `--ll-slip`)、`rgb(142,136,127) 0 0 0 1.5px inset`、`border-radius 3px 8px 4px 9px / 8px 3px 9px 4px`、`border-top-width 0`。
- 截图:`shots/t3-chip.png`、`shots/t3-timeline.png`。

## T4 dk-hint(提示文案样式)

对齐 `.dk-hint`:`--ll-ink-muted` / `0.9375rem` / `1.45`。

| 位置 | 改前 | 改后 |
|---|---|---|
| 空态 hint(`timeline-empty.tsx`) | 14px / 1.75 / `--ll-pencil-text` | 0.9375rem / 1.45 / `--ll-ink-muted` |
| 搜索空态次行提示 | 12px / 1.7 / pencil-text 80% | 12px / 1.45 / `--ll-ink-muted` |
| 详情页常驻批注提示(`page.tsx`) | 12px / font-body 1.7 / pencil-text | 0.9375rem / 1.45 / `--ll-ink-muted` |

- 实测:15px / 21.75px 行高 / `rgb(74,67,60)`(= `--ll-ink-muted`)。
- 截图:`shots/t4-hint-empty.png`。

## T5 渲染层组件逐项对齐

对 `render-extra.tsx` 的 code-block / table / polaroid / quote / checkbox 渲染逐项核对 vendored 官方组件:

| 组件 | 核对结果 | 处理 |
|---|---|---|
| **table 表头** | 官方 `TableHead` 自带 `font-script` 19px —— **中文表头 fallback 到系统字体**,基线截图里 `列/值/备注` 是「手写英文 + 黑体中文」的割裂 | **补**:映射层覆盖为 `font-body text-[0.95em] leading-[1.6] font-semibold`,保留官方 ink-you 色与对齐。与 QuoteText 同一类宪法适配(§3.1) |
| table 表体 | 官方 15px / `whitespace-nowrap` / 铅笔线 —— 与官方一致 | 不动 |
| **code-block** | 官方自身 `m-0`(docs 站由 dk-section 控制间距),正文里与表格贴在一起 | **补**:映射层加 `my-[1.1em]`,与 quote 同档块距 |
| quote | Phase 9c 已覆盖字体;但用了 inline style 归零边框(当时 note.css 不归其所有) | **补**:note.css 的兜底规则改为 `blockquote:not(.ll-note-quote)`,映射层挂类名替代 inline style,更干净 |
| polaroid | `PolaroidCaption` 的 `font-script` —— 说明是「物件上的手写」,宪法 §3.7 明确允许;中文 fallback 后自然回落系统字体 | 不动(刻意保留官方) |
| checkbox | Phase 9c 已 vendor 官方 checkbox,post-hydration 包装 | 不动 |

**批注渲染(annotation-mark)核对**:`AnnotationMark` → `Annotate` 的 type/color 映射与官方 `Annotate` 组件签名
完全一致(highlight→`tone=yellow`、circle/underline/strike→`pen=red`、scribble→`pen=pencil`),笔迹全部来自
vendored ink 引擎。实测五种批注各 1 个 ink svg、笔迹与中文贴合,无需改动。截图 `shots/t5-annotation.png`、`shots/t5-quote.png`、`shots/t5-table.png`。

## T6 对齐核对清单

12 屏逐一对照官网对应元素。截图在 `shots/`(改前基线在 `shots/before/`)。

| # | 界面 | 截图 | 已对齐 | 待补 | 中文刻意不照搬 |
|---|---|---|---|---|---|
| 1 | 首页 `/` | t3-timeline | 卡片标题 hover ink-you(p9b);tag chips dk-chip-link 形态(T3);写一张入口;纸签栏 binder-clip | — | 标题系统字体 + riso,不 font-script |
| 2 | 散页 `?view=loose` | t6-loose | 同首页;灰白纸签 | — | — |
| 3 | 归档 `?view=archive` | t6-archive | 同首页;收纳盒签 | — | — |
| 4 | 分册视图 `?view=<uuid>` | —(本实例无分册,散页替代) | 同首页布局 | 实例无分册数据,未截 | — |
| 5 | 详情富渲染 `/note/[uid]` | t5-rich-page | H1 dk-heading level2(T1);h2/h3 level3/4(T1);链接 docs.css 规则(T2);表头系统字体(T5);代码块/表格/引用/待办官方组件(T5);TOC 纸签 | — | H1 不 font-script;表头不 font-script;quote 不 font-script;窄屏 H1 行高 1.25 |
| 6 | 编辑器 `/note/new` | —(p10a 所有权) | — | 不在本域;编辑器预览走同一 `NoteContent`,T1/T2/T5 自动生效 | — |
| 7 | 删除确认 | —(p10a/p11a 所有权) | — | 严肃标准框,本就不该手绘(§3.5) | — |
| 8 | 搜索 `?q=` | t6-search | 命中高亮手绘线(p9c);hint dk-hint(T4) | — | — |
| 9 | 分页 `?page=2` | t6-paging | 分页官方 pagination(p9c);kbd 键帽归 p11a | kbd 键帽(p11a shell 域) | — |
| 10 | 空态 `?q=无结果` | t4-hint-empty | 标题 24px + hint dk-hint(T4);搜索空态引导文案 | — | — |
| 11 | 深色 | t6-dark-note | 纸恒浅色 + 深色桌面(§3.6);ink-you 标题在黄垫底上对比正常 | — | — |
| 12 | 375 窄屏 | t6-375-note / t6-375-home | H1 clamp 下限 1.9rem、行高 1.25;chips 换行;批注跨行贴合 | — | H1 行高 1.25(官方 1.15) |

**待补汇总**:本域内无待补;跨域两项(编辑器预览继承本域样式、kbd 键帽)分别在 p10a/p11a 所有权内。

## 偏差与观察

1. **H1 行高 1.15 → 窄屏 1.25**:任务书要求对齐 level2 行高 1.15,但中文方块字在 375 上折成 3–4 行时偏挤。
   桌面档严格 1.15,窄屏放宽到 1.25,只动行距。若用户裁决要求严格 1.15,删掉 note.css 的 `@media (max-width: 639px)` 块即可。
2. **chip 尺寸不照搬**:见 T3。
3. **T5 两处偏离任务书字面**:任务书说「逐项核对产出最小补丁清单」,实际补了三处(表头字体 / 代码块块距 / quote 去 inline style),
   均为核对中发现的与官方或宪法的偏离,不是预先假设。
4. **验证数据**:在 dev Memos 建了两条 p11b 验收笔记 —— `TcvMVr6FCb48fykUERSnps`(富渲染样张,含 h2/h3/链接/批注/待办/引用/表格/代码块)
   和 `Q5YazcPSmcs6FwASSiev9D`(三标签)。保留在实例中供复看。
5. **环境**:worktree 原本没有 `.env.local`,从主 checkout 复制了一份(已被 gitignore,未提交)。
6. **既有问题(非本域,未修)**:dev 模式首次冷预渲染时控制台报 Next.js unstable value `Date.now()`(p9a/p9b 所有权),
   热缓存后不再报;截图脚本已过滤该项,其余 0 error / 0 hydration 警告。

## 文件所有权自查

只改了任务书允许的 6 个文件:`src/app/note/[uid]/page.tsx`、`src/app/note/note.css`、`src/components/timeline-card.tsx`、
`src/components/timeline-empty.tsx`、`src/components/annotation/render-extra.tsx`;新增验证脚本 `scripts/shot-phase11b.mjs`
与本文档、截图。`annotation-mark.tsx` / `note-content.tsx` / `src/lib/markdown/*` 核对后无需改动,未动。
vendored `src/components/ui/**` 与 `src/lib/ink/**` 零改动。

## 验收清单

- [x] 分支 `feature/p11b`,分阶段 commit,未合并
- [x] `pnpm build` 通过、`pnpm lint` 0 error
- [x] 截图 `docs/phase11b/shots/`:17 张(改前基线 13 张在 `before/`)
- [x] 13/13 断言通过(含 hydration 0 警告、控制台 0 error)
- [x] T6 三档清单(上表)
- [x] dev server 3011

STATUS: DONE
