# Phase 42 FINDINGS —— 首页右栏手绘统计(官方 chart)

日期:2026-12-02 · 分支:`feature/p42` · worktree:`app-p42` · dev server:3047(未合并)

## 做了什么

首页右侧新增一块可 sticky 的「笔记动态」纸张统计卡,数据全部由服务端从
**真实笔记**聚合后传入。没有浏览埋点,所以不做浏览量/点击量,只展示能从笔记本身
推算的四项:总笔记数、总字数、近 14 天每日新增、分册分布。

## 数据口径(主控裁决,不造假指标)

| 指标 | 口径 | 实现 |
|---|---|---|
| 总笔记数 | `parent == null` 的 **NORMAL** 笔记(归档不计) | 分页跟随 `nextPageToken` 拉全量,上限 `STATS_MAX_NOTES = 1000` |
| 总字数 | 与详情页同口径:剥掉 `<!--ll:…-->` 元数据、HTML 标签与空白后按码点数(emoji 算一个) | `countBodyCharacters()`(`workspace.ts`) |
| 近 14 天每日新增 | 按 `createTime` 转**本地日期**,含今天在内的 14 天,缺失日补 0 | 官方 `BarChart`,x 轴为 `M/D` |
| 分册分布 | 每条笔记的 `space` 归桶;`space` 为空 = 散页;指向已删分册的归「未知分册」;按数量降序 | 官方 `DonutChart` + 系统字体图例 |
| 归档 | 不进任何统计(与「归档是独立入口、默认列表不含归档」一致) | 列表接口默认 `state=NORMAL` |

真实数据核对(2026-12-02 当前库):13 篇 / 2,189 字 / 散页 8 + 手绘笔记 5 /
12-01 新增 9、12-02 新增 4。页面显示的 13、2,189、8、5 与独立 Node 复算完全一致。

> 时间口径注意:图表用的 14 天窗口是**服务器本地日**,与日历筛选(Phase 33)的
> 本地日解释一致;`createTime` 是 UTC,聚合前先转本地日期。

## vendor 的官方 chart 子系统

代理 `127.0.0.1:10808` 拉 `https://kevintngo.github.io/looseleaf/r/chart.json`
(218,480 B;与缓存副本 SHA-256 一致),按 JSON 的 `files` 路径原样落盘:

| 路径 | 内容 |
|---|---|
| `src/components/ui/chart.tsx` | 官方 chart 主件(ChartContainer / BarChart / LineChart / Pie / Donut / Radar / Gauge / Sparkline / Heatmap / Tally) |
| `src/lib/ink/charts/*.ts` | chart-build / data / layout / heat / mini / polar / scale / types / xy |
| `src/lib/ink/recipes/chart-ink/*.ts` | mark / mini / parts / polar / xy(ink 笔迹 recipe) |

`registryDependencies` 里的 ink / paper / looseleaf-theme 本仓库已 vendor,未重复拉取;
未引入任何新依赖。**`src/lib/ink/recipes/chart-ink/**` 不在任务书「只许改/建」的
显式清单里,但它是 chart.json 的 files 成员、chart.tsx 的直接依赖,缺了编译不过,
故按第 1 步「按 JSON 里 files 路径落盘」一并新增。**

## 组件与实现

- `src/components/shelf/paper-stats.tsx`(新):`Paper` 纸卡 + `Separator` 铅笔分隔 +
  官方 `BarChart`(14 天新增)+ 官方 `DonutChart`(分册分布)+ 空状态 `Doodle`。
- 卡面自有文字(标题、总量、图例、口径脚注)一律系统字体栈 + `ll-num`,
  不手绘数字(宪法 §3.2-7);手绘感来自纸面、两条 ink 图与空状态发芽涂鸦。
- 官方 chart 内部的 x 轴刻度(`11/19` 等)按组件自带 `font-script` 绘制 —— 是拉丁数字,
  不存在中文 fallback 问题;**中文图例由我们自己用系统字体渲染**,避开 `font-script`
  对中文的 fallback(与 Phase 33 日历同一处理原则)。
- 装饰纪律:整卡只有顶部一条 masking 胶带(本屏新增装饰 = 1)。
- 图表颜色:未写死颜色,ink recipe 通过 `SLOT_KEYS` 取 `--ll-marker / --ll-ink-you /
  --ll-green / …`,图例圆点复用同一份槽位表,色标与扇区严格一致。
- 布局:右栏 `sticky top-14 w-52 self-start`,`xl`(≥1280)显示、以下隐藏;
  `xl` 时容器放宽到 `max-w-6xl`,列表仍有约 640–656px,不被统计卡挤窄。
- 降级:Memos 不可用 → 「统计暂时不可用。」;0 篇 → 发芽涂鸦 + 「还没有可统计的笔记。」;
  近 14 天无新增但总量 > 0 → 纯文字「这 14 天还没有新笔记。」。

## 验证(真实 CDP 渲染)

- 1440×1200:`aside` 208px,右缘 x=1051;卡内 `[data-chart]` = 2,Barchart/Donut
  的 ink SVG 各 1 个;hover tooltip 走官方 chart 的 Paper 便签。
- 断点:1280 显示(cardW 208)、1279 隐藏;375 移动端隐藏且 `scrollWidth = 375`
  (无横向溢出)。
- sticky:滚动 900px 前后卡片 `top` 恒为 76px(顶栏 56 + pt-5 20),与左栏日历同步跟随。
- 控制台 **0 error / 0 warning / 0 hydration 提示**。
- `pnpm build` 通过;`pnpm lint` 0 error(仅 5 条既有脚本 warning,非本域文件)。

## 截图(`docs/phase42/shots/`)

| 文件 | 内容 |
|---|---|
| `home-xl.png` | 1440 宽首页:右栏「笔记动态」卡(13 篇 / 2,189 字 / 14 天柱状 / 分册环图) |
| `home-narrow.png` | 1024 宽:统计卡整体隐藏,两栏布局与改动前一致 |
| `home-empty.png` | 空数据态:指向独立空 Memos 实例(0 篇)渲染,发芽涂鸦 + 「还没有可统计的笔记。」 |

> 空数据截图不是假数据:临时在 8082 起了一个**全新的空 Memos 实例**,用该实例的
> 管理员 JWT 重启 dev(3047)真实渲染;验后已停实例、恢复 8081 与 `.env.local`。
> 空实例的数据目录 `qoder/.tmp-p42-empty` 为仓库外临时目录。

## 文件所有权自查

- 改:`src/app/page.tsx`(放入右栏 + Promise.all 聚合)、`src/lib/memos/workspace.ts`(新增 `loadNoteStats`)
- 新增:`src/components/shelf/paper-stats.tsx`、`src/components/ui/chart.tsx`、
  `src/lib/ink/charts/**`、`src/lib/ink/recipes/chart-ink/**`、本文件、截图
- 未碰:sidebars、editor、render-extra、annotation、note 页、timeline、layout、CLAUDE.md

STATUS: DONE