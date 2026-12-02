# 任务书:Phase 40 首页侧栏官方化试验(对比截图,用户看图决定)
你是 p40。目标:用官方 `sidebar` 组件重做首页左侧栏,**保留全部现有功能**,产出与当前实现的对比截图供用户裁决。**不合并**。
## 官方 sidebar 是什么(主控已核实)
registry:ui,描述="挂屏顶的便签本:米白纸+撕边顶+长尾夹,行有自己的手绘标记";选中行 = 官方 sidebarMark(黄马克笔底+手绘括号);自带移动端 Sheet 抽屉(use-mobile)、可折叠、tooltip、无障碍。
## 步骤
1. 代理 127.0.0.1:10808 从 https://raw.githubusercontent.com/kevintngo/looseleaf/main/public/r/<name>.json vendor:
   - sidebar(23KB,含 files 源码 + src/lib/ink/recipes/sidebar-ink.ts)
   - 依赖中未 vendor 的:sheet、skeleton、use-mobile(hook);button/icon/input/paper/separator/tooltip 已 vendor
   - CLAUDE.md 白名单不改(不在所有权),在 FINDINGS 里列出新增组件清单供主控补
2. 新建 `src/components/shelf/shelf-sidebar-v2.tsx`:用官方 Sidebar 的行模型承载现有功能
   - 分册签(标题+笔记数,选中态用官方 mark)、「全部/散页/归档」、「+ 新分册」行内输入、分册 ⋯(重命名/删除,仅 ADMIN)、防重提交(p33 的守卫逻辑照搬)
   - 日历块(复用现有 shelf-calendar 组件)放行列表下方,sticky
   - 权限门禁(p28b 逻辑):非 ADMIN 隐藏新分册/管理入口
   - 移动端:官方 Sheet 抽屉接管(现有窄屏方案对比)
3. page.tsx 仅做最小替换(引 v2 取代 v1),其余不动;v1 文件保留
4. **对比截图**(同视口 1440×1000、同数据、同视图):①当前 v1 侧栏 ②官方 v2 侧栏 ③选中态特写 ④375 移动抽屉;FINDINGS 写明功能移植清单与差异、风险
## 文件所有权
只许改/建:src/components/ui/sidebar.tsx、sheet.tsx、skeleton.tsx(新)、src/hooks/use-mobile.ts(新)、src/lib/ink/recipes/sidebar-ink.ts(新)、src/components/shelf/shelf-sidebar-v2.tsx(新)、src/app/page.tsx(最小替换)。
不许碰:editor、render-extra、annotation、timeline-*、note 页、layout、CLAUDE.md、shelf-sidebar.tsx(v1 保留作对照)。
## 交付
分支 feature/p40;build/lint;对比截图 docs/phase40/shots/;FINDINGS(功能移植清单+新增依赖组件清单+风险);STATUS: DONE;dev 3045;不合并
