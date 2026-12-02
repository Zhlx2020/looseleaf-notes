# 任务书:Phase 26 编辑器滚动布局修复(用户实测两条)
你是 p26。先读 CLAUDE.md、docs/phase10a/FINDINGS.md。
## 1. 右栏预览越写越长→下滑后工具栏不可用
现状:编辑器随内容增高,下方看不到预览;页面上滑后工具栏(sticky?)被遮挡/不可点。
修:编辑器整体改为**视口高布局**——工具栏固定在编辑器顶部(在其容器内 sticky 或 flex 顶栏),左右两栏各自**独立滚动**(各自 overflow-y-auto,高度 = 视口减工具栏/顶栏)。写多长预览都能在右栏内滚,工具栏始终可见可点,不覆盖内容。
注意:textarea 与 overlay 的滚动同步逻辑(Phase 8/10a)要随容器滚动适配,保持遮蔽对齐。
## 2. 工具栏出现滚动条
现状:工具栏区域有滚动条(横向或纵向)。
修:消除视觉滚动条——若横滚是窄屏设计需要滚,用 `scrollbar-width:none`+`::-webkit-scrollbar{display:none}` 隐藏但保留滚动手感;桌面宽屏不应出现任何滚动条。检查是哪个容器溢出的。
## 文件所有权
只许改:src/components/note/editor.tsx、src/app/note/editor.css、src/app/note/new/page.tsx(如需布局壳)。
不许碰:其他一切。
## 交付
分支 feature/p26;build/lint;截图 docs/phase26/shots/(长文编辑:工具栏固定+右栏独立滚动;工具栏无滚动条;overlay 对齐仍正确);FINDINGS STATUS: DONE;dev 3031;不合并
