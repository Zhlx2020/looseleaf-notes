# Phase 45 FINDINGS —— 侧栏适配修复(去日历 + 消空白)

日期:2026-12-02 | 分支:`feature/p45` | STATUS: DONE(未合并)

## 改动(仅 `src/components/shelf/shelf-sidebar-v2.tsx`)

1. **移除日历块**:`ShelfCalendar` / `SidebarFooter` 引用与渲染整块删除。
   `shelf-calendar.tsx` 文件保留,但仓库内已无活代码引用它(仅遗留的死文件 `shelf-sidebar.tsx` v1 还 import)。
   `?date=` 服务端筛选逻辑(page.tsx)未动,仍可用,只是 UI 不再露出日历入口。
2. **消空白/贴顶**:桌面外层容器 `sticky top-14 h-[calc(100dvh-4.5rem)] w-64` →
   `sticky top-14 shrink-0 self-start [--sidebar-width:192px]`。去掉通高后,官方 Sidebar 的
   `h-full` 落在 auto 高度父级上即内容高度;宽度经 CSS 变量覆盖(官方 Paper 写死
   `w-(--sidebar-width)`,cn/tailwind-merge 保证 `[--sidebar-width]` 是唯一干预点)。
   长尾夹仍在顶部;移动端 Sheet 抽屉分支未动。
3. **收窄**:256 → **192px**。

## 关键取舍:为什么是 192 而不是 brief 提的 232/224

brief 的验收标准写明「**以 1440 视口下列表 ≥640px 为准**」。实测布局数学(page.tsx,未改):

```
1440 视口:容器 max-w-6xl(1152) − px-8(64) − 右统计卡 aside w-52(208) − 两个 gap-6(48)
        = 832px 分给 侧栏 + 列表
232px → 列表 600px(实测吻合)  ✗
224px → 列表 608px              ✗
192px → 列表 640px(实测吻合)  ✓
```

即 brief 给的两个候选值都到不了 640(疑似估算时未计入右统计卡 208px)。
取「能满足 ≥640 的最宽侧栏」= 192px。192px 下侧栏行(图标 + 分册名 + 计数)全部排得开,
截图目视不挤。若嫌 192 过窄,退回 232/224 的代价是列表 600/608px —— 需要用户定版。

## 验证(scripts/verify-phase45.mjs + measure-phase45-cols.mjs,CDP 无头 Chrome)

| 项 | 1920 | 1440 | 1280 | 375 |
|---|---|---|---|---|
| 横向滚动条 | 无 | 无 | 无 | 无 |
| 侧栏 top | 56px(= top-14) | 56 | 56 | —(抽屉) |
| 侧栏宽 | 192px | 192 | 192 | 18rem(官方抽屉,未动) |
| 侧栏高(内容高) | 321px | 321 | 321 | 通高 Sheet |
| 日历残留 | 无 | 无 | 无 | 无 |
| 列表列宽 | 640 | 640 | 640 | — |
| 抽屉可开 | — | — | — | ✓(触发按钮 → Sheet) |

截图:`docs/phase45/shots/home-{1920,1440,1280}.png`、`home-375-drawer.png`。
`pnpm build` ✓、`pnpm lint` ✓(仅 scripts/ 旧警告,与本次无关)。

## 备注

- 移动端抽屉与桌面共用 `ShelfNav`,日历在抽屉里也一并消失 —— 与「UI 不再露出日历」一致。
- dev 3050 验证通过;`--sidebar-width` 覆盖不影响官方移动抽屉(它自带 `SIDEBAR_WIDTH_MOBILE`)。
