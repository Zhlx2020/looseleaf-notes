# 任务书:Phase 16 首页域(写一张恢复 + 滚轮复现)

你是 p16。先读 CLAUDE.md、docs/phase13a/FINDINGS-followup.md。

## 1. 「写一张」恢复旧形态(用户:「感觉不如之前的按钮」)
- 现状:p13a 去重时删了列表区空白卡,只剩顶栏铅笔字+红线的朴素版,用户不满意
- 修:恢复第二轮会议定版的**置顶空白卡形态**(88px 高、手绘铅笔图标、「写一张」、N 键徽标、空态光标闪烁语义);顶栏的「写一张」按钮移除或仅保留图标入口(二选一以视觉最佳为准,FINDINGS 记录)。去重原则不变:全站单一主入口。恢复后须与搜索去重共存(搜索仍单份)。

## 2. 滚轮偶发卡死(用户:「悬停笔记块偶尔滑轮划不动」)
- 代码层无 wheel/overscroll 拦截(主控已查),需 CDP 活体复现:悬停卡片(含 hover 显形态)上派发 wheel 事件序列,量页面 scrollY 增量;对比悬停 vs 非悬停、菜单开/关态
- 嫌疑:sticky 顶栏命中区、⋯ 菜单 portal 的 fixed 层、Paper 内部结构、smooth-scroll 干扰
- 找到根因修复;若无法 100% 复现,把最可疑项(如 portal 容器 pointer-events/overscroll)加固并在 FINDINGS 记录复现步骤与结论

## 文件所有权
只许改:`src/app/page.tsx`、`src/components/chrome/topbar.tsx`、`src/components/timeline-card.tsx`、`src/components/new-note-card.tsx`、`src/components/shelf/note-menu.tsx`、`src/app/globals.css`(如需)。
不许碰:editor、render-extra、toc、note 页、layout、CLAUDE.md。

## 交付
1. 分支 feature/p16;build/lint 过
2. 截图 docs/phase16/shots/:恢复后的写一张空卡、滚轮复现对比(修前/修后 scroll 数据)
3. docs/phase16/FINDINGS.md STATUS: DONE;dev 3021;不合并
