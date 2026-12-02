# 任务书:Phase 13c 编辑器收尾(用户实测 2 条)

你是 p13c。先读 `CLAUDE.md`、`docs/phase10a/FINDINGS.md`。两条用户反馈:

## C1. 编辑栏字体与显示字体不统一、非手写风格(用户)
- 现状:编辑器 textarea 字体与右栏/详情页渲染字体不一致(用户感到割裂)
- 修:①textarea 字体栈与渲染正文一致(同一 `font-body` 系统字体栈——中文无法真手写,但**编辑与预览必须同字体同字号同行高**,消除跳变);②overlay 遮蔽层字体与 textarea 严格一致(projectEditorText 的 mirror 已对齐,复核);③若 textarea 用了 monospace 请改回正文字体
- 文件:editor.css、editor.tsx(如需)

## C2. 「清批注」按钮不知用途(用户)
- 现状:工具栏有「清批注」,语义晦涩
- 修:移除该按钮(批注解包已由「再点一次 toggle」覆盖,无需单独清批注键);若确需保留清除能力,改为在选中批注时出现的语义明确操作,不要常驻工具栏。FINDINGS 记录取舍。
- 文件:editor.tsx

## 文件所有权
**只许改**:`src/components/note/editor.tsx`、`src/app/note/editor.css`、`src/lib/editor-annot.ts`(如需字体对齐)。
**不许碰**:render-extra、pager、workspace、note 页、note.css、topbar、page.tsx、shelf-sidebar、timeline-*、CLAUDE.md(p13a/p13b 并行所有)。

## 交付
1. 分支 `feature/p13c`,分阶段 commit;build/lint 过
2. 截图存 `docs/phase13c/shots/`:编辑器字体与预览一致(左右对照)、工具栏去「清批注」后
3. `docs/phase13c/FINDINGS.md`,末尾 `STATUS: DONE`
4. dev server 3015;**不合并**