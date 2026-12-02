# 任务书:Phase 28 删除分册弹框层叠修复
你是 p28。用户报「删除分册,弹框有问题」。主控已复现:`shots/repro-book-delete.png`——DeleteBookDialog(fixed inset-0 z-overlay bg-black/40,src/components/shelf/shelf-sidebar.tsx:517)渲染在侧栏 Paper 的层叠上下文内(sticky+isolate),遮罩不可见、面板被笔记卡盖住,只从两卡缝隙露出「删除分册」白条。
## 任务
1. DeleteBookDialog(以及同文件的 RenameBookDialog)改为 **createPortal 到 document.body**,z-index 用 --ll-z-overlay 之上(参照 phase8 的 note-menu portal 方案);遮罩正常压暗全屏,面板居中浮于一切内容之上
2. 关掉对话框后焦点归还触发按钮;Esc 关闭保持不变
3. 真实鼠标验证:点分册「…」→删除分册→截图(全屏遮罩+居中面板);重命名同验
## 文件所有权
只许改:src/components/shelf/shelf-sidebar.tsx。
不许碰:其他一切(p27 正在改 /api/spaces,你不碰 API)。
## 交付
分支 feature/p28;build/lint;截图 docs/phase28/shots/(前后对比);FINDINGS STATUS: DONE;dev 3033;不合并
