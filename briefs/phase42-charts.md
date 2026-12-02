# 任务书:Phase 42 首页右栏手绘统计(官方 chart)
你是 p42。先读 CLAUDE.md、knowledge/looseleaf-kb/04-components.md。
## 需求
首页右侧留白放一块「纸张统计卡」,用手绘图表展示笔记动态,丰富主题(参考官网 #/components/chart)。
## 口径(主控裁决,不要做假指标)
没有浏览埋点,只展示**可从笔记本身推算的真实数据**:近 14 天每日新增(柱状或热力)、分册分布(饼/条)、总笔记数/总字数。卡上注明「笔记动态」,不要写"浏览量/点击量"。
## 步骤
1. 代理 127.0.0.1:10808 vendor 官方 chart 子系统:public/r/chart.json(75KB 主件)+ 其 files 里的 src/lib/ink/charts/*(chart-build/data/layout/heat/polar/xy/scale/types/…) → 按 JSON 里 files 路径落盘;依赖 ink/paper/looseleaf-theme 已 vendor
2. 新建 src/components/shelf/paper-stats.tsx:Paper 纸卡 + 1-2 个图(建议 14 天新增用柱状或热力日历,分册分布用横向条/饼),数据由 page.tsx 服务端聚合传入(近14天 created_ts 计数 + 每分册计数);空数据优雅显示
3. 布局:首页右栏 absolute/sticky 对称于左侧日历;xl 显示,<1280 隐藏;每屏新增装饰 ≤1 块
4. 图表颜色走 --ll-* token;不引入新依赖(纯 ink 绘制)
## 文件所有权
只许改/建:src/components/ui/chart.tsx(新)、src/lib/ink/charts/**(新)、src/components/shelf/paper-stats.tsx(新)、src/app/page.tsx(放入 + 聚合查询)、src/lib/memos/workspace.ts(如需聚合)。
不许碰:sidebars、editor、render-extra、annotation、note 页、timeline、layout、CLAUDE.md。
## 交付
分支 feature/p42;build/lint;截图 docs/phase42/shots/(xl 首页带统计卡、窄屏隐藏、空数据态);FINDINGS(数据口径+组件清单);STATUS: DONE;dev 3047;不合并
