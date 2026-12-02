# 任务书:首页列表分页(与 Phase 8 并行)

你是 paging agent,在隔离 worktree 中工作。先读 `CLAUDE.md`(项目宪法,尤其 §5 Memos 契约)。背景:首页列表目前**全量拉取无分页**(现已 26+ 条,会无限增长),用户点名"笔记首页没有做分页"。

## 需求

- **服务端分页**(不要前端切片):每页 20 条,URL `?page=N` 与现有 `view/q/tag` 参数组合生效
- 「全部」「散页」「归档」「分册」「搜索」各视图统一走分页
- 底部分页条:上一页 / 下一页 + 页码信息(当前页/总页数或"第 N 页"),手绘风格——用 `--ll-*` token 与白名单组件/原语,视觉对齐纸签语言;只有一页时不显示
- 无更多数据时下一页置灰/隐藏

## 先实测再动手(Memos 分页契约)

- Memos REST listMemos 的分页参数(pageSize / pageToken / offset?)**用真实请求探针验证**,不许按 proto 直觉写——参照 `scripts/probe-phase6.py` 的探针风格,脚本存 `scripts/probe-paging.py`
- **总数问题重点实测**:列表响应是否带 total?若没有,评估方案(如"再拉一页看是否有数据"决定下一页可点性;或首拉 pageSize=1 探总数)——把实测结论与所选方案的取舍写进 FINDINGS
- 搜索态(`content.contains`)与分页参数组合也要实测(可能 pageToken 在 CEL 过滤下行为不同)

## 文件所有权(严格执行——Phase 8 agent 正在并行改编辑器/菜单/画板)

**只许改/建**:
- `src/lib/memos/workspace.ts`(CEL 组装+分页参数)
- `src/app/api/memos/route.ts`(透传分页)
- `src/app/page.tsx`(读取 `?page=`)
- `src/components/timeline-list.tsx` 与新建的分页条组件(如 `src/components/shelf/list-pagination.tsx`)
- `scripts/probe-paging.py` 等探针/验证脚本、`docs/paging/`

**不许碰**:editor*、note-menu、note-canvas、note/pager、shelf-sidebar、shelf-search、annotation-mark、CLAUDE.md(这些归 Phase 8)。

## 交付

1. 提交到 `feature/paging` 分支(分阶段 commit)
2. `pnpm build` / `pnpm lint` 通过
3. 截图存 `docs/paging/shots/`:分页条样式、第 2 页内容(证明真分页非前端切片)、搜索+分页组合、分册视图分页
4. 写 `docs/paging/FINDINGS.md`:分页契约实测结论/总数方案取舍/截图清单/自验结果
5. **不合并**,主控验收后执行

完成后在 FINDINGS.md 末尾写一行 `STATUS: DONE`。
