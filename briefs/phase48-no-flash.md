# 任务书:Phase 48 消除"无限闪动"(用户报侧栏闪)
你是 p48。主控已实测定位(不要再猜):
- 侧栏 DOM 完全静止(3s 12 次采样哈希一致、0 变更),不存在渲染循环
- 页面上仅有的持续动画:**①「写一张」卡里的 typewriter 光标 `ll-caret 1.1s steps(1) infinite`(桌面常显,恰好位于侧栏右侧同一行——用户读作"侧栏闪")**;②375 专用 animate-pulse(sm:hidden,桌面不显示)
- 侧栏内部有 5-6px 溢出(197>192, 327>321)→ 出现横竖两条滚动条
## 修法
1. **new-note-card.tsx**:去掉无限闪烁光标——给 Typewriter 传 `cursor={false}`,保留静态提示文字(或换成不闪的静态细线,二选一,以安静为准);同理检查该卡是否还有其它动画
2. **shelf-sidebar-v2.tsx**:消除溢出滚动条——行内容 `min-w-0`,计数/⋯ 不撑破;滚动区隐藏滚动条视觉(`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`)但保留滚动;确认 192px 宽度下无横向溢出
3. 全站 grep 一遍 `animate-pulse`/`infinite` 动画,只保留有明确交互语义的(如按钮按下),其余改静态;写进 FINDINGS 清单
## 文件所有权
只许改:src/components/new-note-card.tsx、src/components/shelf/shelf-sidebar-v2.tsx、另外确认为"无限闪"来源的极少数文件(在 FINDINGS 说明)。
不许碰:page.tsx、timeline-*、editor、render-extra、annotation、canvas、CLAUDE.md(p47 在改 page/timeline)。
## 交付
分支 feature/p48;build/lint;截图(写一张卡静止态、侧栏无滚动条 1440/1280);FINDINGS(动画清单与处置);STATUS: DONE;dev 3053;不合并
