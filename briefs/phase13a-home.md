# 任务书:Phase 13a 首页布局修复(用户实测 3 条)

你是 p13a。先读 `CLAUDE.md`、`docs/phase11a/FINDINGS.md`(顶栏是 p11a 加的)。用户实测反馈三项,全部修复。

## A1. 首页搜索 + 写一张重复(用户:「首页搜索,写一张重复」)
- 现状:p11a 顶栏加了搜索框 + 「写一张」按钮,但列表区原有的搜索框与「写一张」空卡仍在,一屏出现两份
- 修:收敛为**一份**。方案:顶栏搜索框作为全局唯一搜索入口(输入→跳 `/?q=`),列表区搜索框删除;「写一张」只保留一处(优先保留顶栏按钮,删除列表空卡;或反之,选视觉更干净、不破坏「N 快捷键 + 空白卡光标在闪」的空态语义者,并在 FINDINGS 记录取舍)。搜索需继续支持 view 范围联动(在分册视图里搜仍限制该分册)。
- 文件:topbar.tsx、page.tsx

## A2. 纸签栏长尾夹丑(用户:「黑色类似夹子很丑」)
- 现状:p9b 给侧栏各签顶加了 black binder-clip
- 修:去掉长尾夹(用户不喜欢)。侧栏签回归**短胶带**或其他更克制的固定件视觉;或只保留「全部」一个物件、其余素签。选最克制方案,FINDINGS 记录。
- 文件:shelf-sidebar.tsx

## A3. 点击「手绘笔记」侧栏项无效(用户)
- 现状:唯一的真实分册「手绘笔记」当前 0 条笔记,点击它应进入该分册视图(空态),但用户反馈"无效"
- 修:核查分册签的点击/链接目标与 `?view=book&space=...` 路由;确保 0 条笔记的分册也能正确进入其(空)视图并有明确空态反馈(不是无反应)。同步修「归档」「散页」同类可达性。
- 文件:shelf-sidebar.tsx、page.tsx(如需)

## 文件所有权
**只许改**:`src/components/chrome/topbar.tsx`、`src/app/page.tsx`、`src/components/shelf/shelf-sidebar.tsx`。
**不许碰**:editor、render-extra、pager、timeline-list、note 页、note.css、CLAUDE.md(p13b/p13c 并行所有)。

## 交付
1. 分支 `feature/p13a`,分阶段 commit;build/lint 过
2. 截图存 `docs/phase13a/shots/`:去重后首页(单一搜索/单一写一张)、新侧栏固定件、0 条分册空态
3. `docs/phase13a/FINDINGS.md`,末尾 `STATUS: DONE`
4. dev server 3013;**不合并**