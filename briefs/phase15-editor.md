# 任务书:Phase 15 编辑器域(表格交互 + 分册上下文)

你是 p15。先读 CLAUDE.md、docs/phase10a/FINDINGS.md。两项用户需求:

## 1. 表格结构化编辑器(用户:「表格全是竖线不好操作」)
- 现状:GFM 管线手打难对齐;分屏预览已解决"看不见",没解决"难编辑"
- 修:光标落在表格内(或点工具栏「表格」)→ 弹出**网格编辑器**(行×列输入框、加/删行列、回车跳格、Esc 关闭)→ 确认后生成对齐的 GFM 块经 applyEdit 写回(保撤销栈);无表格时新建 3×3 骨架。弹层走手绘语言(Paper/Popover 原语),对齐官方表格视觉
- 编辑器零 HTML 原则不变:用户永不手打竖线

## 2. 分册视图「写一张」落错册(用户:「点击手绘笔记,新写一张,保存后未出现」)
- 现状:在分册视图点「写一张」新建的笔记不带 space,落进散页,分册视图看不到
- 修:①「写一张」入口把当前分册上下文传给编辑器(如 /note/new?space=spaces/<uid>);②编辑器 persist 创建时带 space(注意 phase6 契约:visibility=SPACE 与 space 联动;创建进分册的笔记按 Memos 语义设 space,visibility 规则实测确认);③保存/回跳回该分册视图;散页视图与全部视图不带 space(维持现状)

## 文件所有权
只许改:`src/components/note/editor.tsx`、`src/app/note/editor.css`、`src/lib/markdown-tools.ts`、`src/components/note/new-note-card.tsx`、`src/app/note/new/page.tsx`、`src/app/page.tsx`(传 context)、新增表格弹层组件。
不许碰:render-extra、toc、shelf-sidebar、timeline-card、layout、CLAUDE.md。

## 交付
1. 分支 feature/p15;build/lint 过
2. 截图 docs/phase15/shots/:网格编辑器弹层、生成对齐 GFM、分册视图写一张保存后出现在该分册
3. docs/phase15/FINDINGS.md STATUS: DONE;dev 3020;不合并
