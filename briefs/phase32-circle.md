# 任务书:Phase 32 多行圈注渲染修复
你是 p32。先读 CLAUDE.md §5(批注)、docs/spike-annot/FINDINGS.md。
## 问题(用户截图)
单行圈注准确;但**跨行选区**的圈注被渲染成一个巨大的椭圆罩住整段(还压到上下行文字),很难看。Phase 3 曾记录这是上游 Circled mode:box 的行为(一个大椭圆),现按用户要求修正。
## 修法(人手圈多行的自然形态)
在 annotation-mark 的圈注渲染处:对选区用 Range/span 的 getClientRects() 取**逐行矩形**:
- 单行(1 个有效 rect):保持现有单椭圆
- 多行(≥2 个 rect):**每行画一个椭圆**(各自围绕该行文字,环与环可以轻微重叠),用 ink 手绘椭圆(带 seed 抖动,行间 seed 递增避免完全一样)
- rect 过滤:忽略高度过小的(内联元素碎片),合并同一行的多个 rect 为该行的水平并集
- 宽度留白:每侧小幅外扩(如 4-6px)包住字形
- 不要改存储格式(仍是 <span data-annot="circle">),只改渲染
## 验收
- 造一条跨 2-3 行的圈注笔记:阅读态截图(每行一个手绘圈、不压上下行),编辑器预览同验
- 单行圈注回归:仍是一个椭圆
- 375 窄屏/深色抽查;scripts 里补一个 verify 脚本可选
## 文件所有权
只许改:src/components/annotation/annotation-mark.tsx、src/lib/markdown/annotate.ts(如需 rect 数据传递)、src/app/note/note.css(如需)。
不许碰:editor、note 页、toc、shelf、timeline、CLAUDE.md。
## 交付
分支 feature/p32;build/lint;截图 docs/phase32/shots/(多行前后对比+单行回归);FINDINGS STATUS: DONE;dev 3037;不合并
