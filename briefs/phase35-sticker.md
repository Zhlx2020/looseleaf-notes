# 任务书:Phase 35 状态贴纸选择器(用户催办:我漏排了)
你是 p35。用户要在详情页**管理右上角状态贴纸**(现在只读,不能改)。
## 契约(已核实)
状态存于 meta 注释 `<!--ll:{...}-->` 的 status 字段(src/lib/memos/meta.ts 编解码);`stickerForStatus/labelForStatus`(sticker-map.ts)映射 10 态;官方 `sticker-picker` 组件已 vendor(10 态选择)。
## 任务
1. 详情页右上贴纸**可点击**:无管理员限制?→ 仅**作者本人或 ADMIN**可改;点击弹出官方 sticker-picker(手绘弹层)→ 选择状态(含「无贴纸」)
2. 保存:更新 meta.status,走 PATCH `updateMask=content`(参照 meta.ts 的编码,保留其余 meta 字段),成功后贴纸即时更新(router.refresh)
3. 无贴纸的笔记:在 ⋯ 菜单加「贴一张」入口(打开同一 picker);贴纸本身也可点击
4. 权限:非作者非 ADMIN 点击贴纸无反应/只读提示
5. 验收:CDP 真实点击贴纸→选态→保存→刷新后贴纸保持;API 断言 meta.status 写入;换回「无贴纸」也验;权限位验证
## 文件所有权
只许改:src/app/note/[uid]/page.tsx、src/components/note/note-actions.tsx(如需)、src/components/shelf/note-menu.tsx(菜单项)、src/lib/memos/meta.ts(如需)。
不许碰:editor、annotation、shelf-sidebar、timeline、layout、CLAUDE.md。
## 交付
分支 feature/p35;build/lint;截图 docs/phase35/shots/(picker 弹层/换后/无贴纸入口);FINDINGS STATUS: DONE;dev 3040;不合并
