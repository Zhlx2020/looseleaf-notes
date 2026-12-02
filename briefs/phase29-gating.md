# 任务书:Phase 29 阅读态净化 + 管理动作权限门禁
你是 p29。先读 CLAUDE.md、docs/phase17/FINDINGS.md(session 已含 role,src/lib/auth/session.ts:45)。
## 用户要求
1. **阅读时的画一笔不应存储到笔记中(严重破坏笔记)**
现状:详情页 NoteActions 的「画一笔」(NoteCanvas)保存会把 ![画板] 追加进正文(appendCanvasReference),任何读者画一笔都改坏笔记。
修:**从详情页移除画一笔入口**(note-actions.tsx);画板仅在编辑器工具栏使用(p10a 已在编辑器提供),写笔记时插图入正文的既有流程保留。note-canvas 组件本身保留(编辑器用)。
2. **管理动作权限门禁(非 ADMIN 不可用)**
NoteMenu(卡片与详情页):移至分册/归档/删除(及置顶)——改为仅 ADMIN(或笔记作者本人)可见/可用;普通用户查看他人笔记时菜单里只剩只读项或整个 ⋯ 隐藏。实现:组件读 session role(BFF GET /api/auth/session),非 ADMIN 且非作者时隐藏管理项;作者本人可编辑自己的笔记(编辑入口保留)。
## 文件所有权
只许改:src/components/note/note-actions.tsx、src/components/shelf/note-menu.tsx。
不许碰:shelf-sidebar.tsx(p28 在改)、editor、render-extra、note 页、API 路由(p27 在改)、CLAUDE.md。
## 交付
分支 feature/p29;build/lint;截图 docs/phase29/shots/(详情页无画一笔;普通用户视角的 ⋯ 菜单;ADMIN 菜单对照);FINDINGS STATUS: DONE;dev 3034;不合并
