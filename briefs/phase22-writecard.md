# 任务书:Phase 22 「写一张」卡片重做(用户三次反馈,前两次均未达标)
你是 p22。用户对比基准:旧版「写一张」是一张**独立浮起的空白卡**(明显卡片边界+投影+hover 上浮),现在却是一条**扁平纸带**(与规则纸混在一起,无边界感)。
参考图:主仓 `shots/final-1-timeline.png`(--add-dir 可读)——那就是用户认可的样子。
## 任务
把 NewNoteCard 重做成独立的浮起卡片:
1. 明显卡片形制:圆角纸卡+纸色+双层轻阴影(对齐 CLAUDE.md §3.11 卡片规格),**与下方笔记卡之间有清晰间距**,一眼是"这一沓的下一张"
2. 高度 88px 左右,手绘铅笔 + 「写一张」18px/600 + N 键帽(已有)
3. hover 上浮 2px+阴影加深;空态时保留"光标在闪"的暗示(如铅笔旁闪烁竖线,reduced-motion 关)
4. **验收必须亲眼看截图对比** final-1-timeline.png 的卡片感,写出"差在哪/怎么对齐"的对照说明——不许只跑断言
## 文件所有权
只许改:src/components/new-note-card.tsx、src/components/index-card.tsx(如需)、src/app/page.tsx(布局间距)、globals.css(如需阴影 token)。
不许碰:editor、render-extra、note 页、shelf、timeline-card、CLAUDE.md。
## 交付
分支 feature/p22;build/lint;截图 docs/phase22/shots/(新卡+hover+参考对照);FINDINGS 含视觉对比说明;STATUS: DONE;dev 3027;不合并
