# 任务书:Phase 23 空态「写下第一张」落错册修复
你是 p23。用户实测:点击「手绘笔记」分册 → 空态页「写下第一张」→ 保存后笔记没出现在该分册。
根因已核实:`src/components/timeline-empty.tsx:82` 的「写下第一张」链接写死 `/note/new?sample=1`,不带分册上下文;而时间线 NewNoteCard 已有 ?space= 参数(p15)。TimelineEmpty 目前只收 query/bookTitle,收不到 view。
## 任务
1. page.tsx 把 `view` 传给 TimelineEmpty(经由 WorkspaceContent 渲染处)
2. TimelineEmpty 的「写下第一张」按 NewNoteCard 同款逻辑拼 href:分册视图 → `/note/new?sample=1&space=spaces/<uuid>`;全部/散页/归档 → 不带 space
3. 验证:CDP 真实路径——进 手绘笔记 分册 → 空态点「写下第一张」→ 写内容保存 → 回该分册视图,新笔记出现在列表(截图前后);同步用 API 断言新笔记 space 字段
## 文件所有权
只许改:src/components/timeline-empty.tsx、src/app/page.tsx(WorkspaceContent 渲染处)。
不许碰:editor、new-note-card、shelf、timeline-card、render-extra、CLAUDE.md。
## 交付
分支 feature/p23;build/lint;截图 docs/phase23/shots/(修复前空态/保存后分册出现笔记);FINDINGS STATUS: DONE;dev 3028;不合并
