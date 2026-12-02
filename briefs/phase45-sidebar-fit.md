# 任务书:Phase 45 侧栏适配修复(去日历 + 消空白)
你是 p45。用户:「侧边栏适配的不是很好,导致画面拥挤,日历可以去除」。
## 截图事实
v2 侧栏:分册行 + 新分册之后有大片空白,日历被顶到底部;日历横向溢出出现滚动条。
## 任务
1. **移除侧栏里的日历块**(shelf-sidebar-v2 中 shelf-calendar 的渲染与 sticky 容器);`?date=` 服务端筛选逻辑保留(无害),但 UI 不再露出日历入口。shelf-calendar.tsx 文件保留但不被引用(或删引用即可)
2. **消空白/贴顶**:侧栏容器改为内容高度 + `self-start sticky top-14`(不再是通高 flex,避免中部空洞);长尾夹仍在顶部
3. **收紧尺寸**:栏宽 256→232px(或 224,以 1440 视口下列表 ≥640px 为准);确认无任何横向滚动条
4. 适配检查:1920/1440/1280 三档截图(侧栏贴顶、列表呼吸感、右统计卡并存不挤);375 抽屉不受影响
## 文件所有权
只许改:src/components/shelf/shelf-sidebar-v2.tsx(必要时 src/components/shelf/shelf-calendar.tsx 不动只断引用)。
不许碰:page.tsx、timeline、editor、render-extra、CLAUDE.md。
## 交付
分支 feature/p45;build/lint;截图 docs/phase45/shots/(1440/1280 对比);FINDINGS;STATUS: DONE;dev 3050;不合并
