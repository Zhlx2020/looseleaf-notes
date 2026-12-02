# Phase 33 追加任务:侧栏官方日历 + 按日期筛选 —— FINDINGS

> 分支:`feature/p33` · dev:`http://localhost:3038`
> 状态:**DONE**(build / lint 通过;未合并)
> 验收脚本:`scripts/verify-phase33-calendar.mjs`(CDP,25 项断言全绿)

---

## 1. 需求

首页左侧栏下方空区放官方日历组件;点某天筛选笔记;滚动时 sticky;再点已选日期取消筛选。

## 2. Vendor 与依赖

从官方 registry 取 `calendar.json`(经 `http://127.0.0.1:10808` 代理),原样落盘:

| 文件 | 来源 |
|---|---|
| `src/components/ui/calendar.tsx` | registry `src/components/ui/calendar.tsx` |
| `src/lib/ink/recipes/calendar-ink.ts` | registry `src/lib/ink/recipes/calendar-ink.ts` |

- 新增依赖 `react-day-picker@10.0.2`(`pnpm add react-day-picker@^10`,走 10808 代理)。
- registry 声明的另外几个依赖(`button` / `icon` / `ink` / `paper` / theme)仓库已有,无需新增。
- 落地脚本:`scripts/vendor-phase33-calendar.mjs`(只做 JSON → 文件,无网络逻辑)。

## 3. 组件本地化(封装在 `src/components/shelf/shelf-calendar.tsx`)

官方月历默认按 330px+ 的弹层设计,侧栏只有 176px:

- `[--cell:1.4rem]`:7 列共 156.8px,实测日历宽 157px ≤ 侧栏 176px。
- 日期 / 月份标题 / 星期改用 **系统中文字体栈 + `tabular-nums`**,不沿用组件的 `font-script`
  (宪法 §3.1 标题不手绘、§3.2-7 数字不手绘)。手绘感保留组件自带的格线、选中圈注、
  今日下划线与禁用斜线 —— 与「手绘感来自装饰而非字形」一致。
- 中文 locale 用 `react-day-picker/locale` 的 `zhCN`;表头压成单字「日一二三四五六」,
  月标题压成 `2026.12`,避免在 22px 单元格里换行。
- 放在分册签 / ＋新分册下方,与纸签栏同一个 `nav`;`nav` 改为
  `sticky top-14 max-h-[calc(100dvh-4.5rem)] overflow-y-auto`(隐藏滚动条),
  日历随侧栏黏住,侧栏变高后底部仍可达。
- 底部一行小字:未选时「点一天,只看当天」,已选时「只看 11 月 20 日 · 再点一次取消」。

## 4. 日期过滤:实测支持服务端 CEL,不需要本地兜底

`scripts/probe-phase33-cel.py` 对真实 Memos 26.11.3 逐条试:

| filter | 结果 |
|---|---|
| `created_ts > timestamp("2000-01-01T00:00:00Z")` | ✅ 200 |
| `createdTs` / `create_time` / `created_time` | ❌ 400 undeclared reference(提示 `did you mean 'created_ts'?`) |
| `created_ts >= timestamp("...") && created_ts < timestamp("...")` | ✅ 200 |
| 带毫秒 `2026-11-30T16:00:00.000Z` | ✅ 200 |
| 与 `space == null` / `content.contains(...)` 组合 | ✅ 200 |

结论:**服务端过滤**,不走 p21 式的本地补充检索。

实现(`src/lib/memos/workspace.ts`):

- 新增 `parseDateRange(date)`:校验 `YYYY-MM-DD`,按**服务器本地时区**把
  「当天 00:00 → 次日 00:00」换成 UTC 半开区间;非法值返回 null(按未筛选处理)。
- `buildWorkspaceFilter` 追加 `created_ts >= timestamp(...) && created_ts < timestamp(...)`;
  该 filter 同时用于主查询与 p21 本地补充检索,日期筛选下补充结果不会越界。
- `?date=YYYY-MM-DD` 与 view / q / tag 组合生效;翻页链接自动保留 date。

## 5. 交互

- 点某天 → `router.push` 保留 view/q/tag、清掉 page、写入 `date`;
- 再点同一天(或点已选日期被 DayPicker 取消选择)→ 删除 `date`;
- 切分册 / 散页 / 归档(侧栏 goto)→ 清 date(与既有「换视图清 tag」一致);
- 顶部标题显示「全部 · 11 月 20 日」,避免忘记筛选还开着;
- 该日期没有笔记 → 空态「这一天还没有笔记」+「清除日期筛选」按钮
  (不显示「写下第一张」:今天写的笔记不落在这个日期下);
- 分页、标签行、搜索框都保留 date 参数。

## 6. 验收结果

`BASE=http://localhost:3038 node scripts/verify-phase33-calendar.mjs`

脚本用 Memos API 造 3 条不同创建日期的样本(POST 实测支持 `createTime`):
11-20 两条(A/B)、11-21 一条(C);CDP 真点击日历,结束后按 id 删除。

```
PASS 侧栏出现官方日历
PASS 日历宽度不超出侧栏                        157/176
PASS 日历渲染当月日期按钮                      days=31
PASS 日期数字使用系统字体(非 font-script)
PASS 11 月 20 日:卡片数 = 2                    count=2
PASS 11 月 20 日:含 A、B,不含 C
PASS 列表标题标出日期                          全部 · 11 月 20 日
PASS 点击 11-21:URL 带 date                    /?date=2026-11-21
PASS 点击 11-21:只剩 C 一条                    count=1
PASS 11 月 21 日标题
PASS 再点同日:URL 去掉 date                    /
PASS 再点同日:列表恢复(>2 条)                 count=5
PASS 再点同日:标题不再标日期                   全部
PASS 点击今天:URL 带当天日期                   /?date=2026-12-01
PASS 点击今天:列表非空                         count=5
PASS 分页链接保留日期筛选                      /?date=2026-12-01&page=2
PASS 空日期:显示「这一天还没有笔记」
PASS 空日期:提供清除筛选入口                  /
PASS 页面确实滚动                              scrollY=323
PASS 滚动后日历仍黏在侧栏原位置                before=433 after=433
PASS 滚动后日历底部仍在视口内                  bottom=591
PASS SSR:服务端渲染的结果只含 11-20 的笔记
PASS 无 console error(忽略既有 dev 冷预渲染警告)
PASS 无 hydration 警告
PASS 清理:种子笔记已删除                      0 left
```

> SSR 断言直接抓 `GET /?date=2026-11-20` 的 HTML:A/B 在、C 不在 —— 证明筛选发生在服务端,
> 不是前端拉全量再过滤。

### 截图 `docs/phase33/shots/`

| 文件 | 内容 |
|---|---|
| `3-home-calendar.png` | 侧栏分册签下方的官方日历(2026.12) |
| `4-date-filtered.png` | 点选 11 月 20 日:圈注 + 标题「全部 · 11 月 20 日」+ 当天两条 |
| `5-date-empty.png` | 10 月 5 日无笔记:「这一天还没有笔记」+ 清除入口 |
| `6-sticky-scrolled.png` | 页面向下滚动后,侧栏与日历仍黏在原位置 |

## 7. 已知限制(如实记录)

1. **日期按服务器本地时区解释。** 单机部署下与用户时区一致;若将来服务端跑在 UTC、
   用户在 UTC+8,「当天」会差 8 小时。届时可把时区偏移一并写进 URL(本阶段不做)。
2. **`defaultMonth` 只在首次挂载生效。** 直接打开 `/?date=...` 会跳到该月;
   已挂载后通过浏览器前进/后退改 date,日历不会自动翻月(选中圈仍正确,列表也正确)。
   点击可见月份的日期不受影响。
3. **侧栏计数与「常用标签」不随日期收窄。** 它们仍是全量统计;日期只筛列表。
4. 日历单元格为 22px(侧栏宽度约束),比官方默认 40px 小;日期仍可扫读,
   触控目标小于 44px —— 侧栏在桌面端使用,窄屏不出现(项目 v1 不做移动端)。

## 8. 构建、lint 与范围

- `pnpm build`:通过(TypeScript、静态生成均通过)。
- `pnpm lint`:0 error(仅仓库既有 scripts 的 unused-vars warning)。
- 新增:vendored `calendar` 两文件、`shelf-calendar.tsx`、验收/探针脚本、本文档。
- 修改:`shelf-sidebar.tsx`(放日历 + sticky + 换视图清 date)、`page.tsx`(解析 date /
  标题 / 空态)、`workspace.ts`(date 过滤)、`timeline-empty.tsx`(日期空态)、
  `CLAUDE.md`(白名单新增 calendar,按 §3.7 流程)、`package.json` / `pnpm-lock.yaml`(react-day-picker)。
- `.env.local` 从主 worktree 复用,gitignore,不提交。

STATUS: DONE
