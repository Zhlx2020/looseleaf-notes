# Phase 12 FINDINGS —— 编辑已有笔记 + 最后收口

日期：2026-12-01 · 分支：`feature/phase12` · 验收服务：`http://localhost:3012`（生产构建）

## 1. 关键缺口：无法编辑已有笔记（已补齐）

### 实现

- 详情页右上角 `⋯` 菜单在 compact 模式下新增「编辑」，跳 `/note/new?edit=<uid>`；时间线卡片菜单不变。
- `Editor` 通过 `useSearchParams` 读取 `edit`，经 BFF `GET /api/memos/<uid>` 加载已有正文；`/note/new` 补 `Suspense` 满足 Next 16 预渲染约束。
- 加载完成前 textarea 只读、保存与画板入口禁用，避免空内容或旧状态覆盖原稿。
- 保存复用既有 `persist`：已有 `savedId` 时走 `PATCH /api/memos/<uid>`（`updateMask=content`），BFF 自动保留 `<!--ll:...-->` 元数据。
- 编辑态点击「保存」成功后 `router.replace` 回详情页；新建态行为不变（仍留在编辑器并盖「已保存」章）。
- 分屏实时预览、overlay 遮蔽、选区包裹、原生撤销、校验与错误展示全部复用，没有重写编辑器。

### 回归中修掉的两个编辑器边界

1. **保存后旧编辑器与详情页并存**：菜单 Portal 挂在 `body`，跳转前未关闭；同时 `router.refresh()` 叠加在导航过程中。修法：「编辑」菜单跳转前 `setOpen(false)`，保存后只 `router.replace`。
2. **以批注段结尾时，在末尾输入暴露 `</span>`**：库里的 `selectionEndOffsets` 是给选区包裹用的，右边界刻意停在闭标签前；普通折叠光标插入必须用 `rawOffsets`。本轮只在 `editor.tsx` 内区分两种映射，不改共享库。

### 验证

`node scripts/verify-phase12.mjs`（真实 CDP 键鼠路径）：

- 标题、正文、已有高亮回显；overlay 不显示标签，右侧预览有真实笔迹。
- 对标题「编辑验收」加圈注、在正文末尾追加段落；可见区无 `</span>`，保存后源码顺序为 `原稿已有高亮</span>\n\n编辑后新增…`。
- 保存走同一 uid 的 PATCH，无 POST；返回详情后标题圈注与新增正文同步，原高亮保留。

## 2. 详情页 skip-link 目标

`src/app/note/[uid]/page.tsx` 的 `<main>` 补 `id="main" tabIndex={-1}`（沿用首页写法并加 `outline-none`）。

验证：真实 Tab 首站为「跳到主内容」，Enter 后 `document.activeElement === main#main` 且 `location.hash === '#main'`。

## 3. 画板 → 正文引用链路回归结论

**合并后链路完整，但复测抓到一处真实断裂并已修复。**

| 入口 | 结果 |
|---|---|
| 编辑器工具栏「画一笔」→ 保存 | 正文出现 `![画板](/file/attachments/<id>)` 并同步回编辑器；详情页 `<img>` `naturalWidth = 618` |
| 详情页「画一笔」→ 保存 | 追加一次新引用（引用数 1 → 2）；重新进入详情页图片真实加载 |

### 断裂与修法

第二次保存画板时 Memos 返回 `400 managed image attachment <id> must be bound to the memo`。根因：`saveDrawing` 在 `updateMask=attachments` 时剔除旧画板附件，而正文仍引用旧附件，Memos 的附件绑定校验拒绝整个更新。

修法：保留历史画板附件、只追加新快照；`appendCanvasReference` 的幂等判断继续生效。画板图仍是正文里的「快照」，多次保存并存（与 Phase 8 既定取舍一致）。

## 4. 截图（docs/phase12/shots/）

| 文件 | 内容 |
|---|---|
| `1-detail-edit-entry.png` | 详情页 `⋯` 菜单含「编辑」 |
| `2-edit-existing-roundtrip.png` | 编辑已有笔记：标题 + 正文 + 高亮回显，分屏预览 |
| `2b-edit-existing-modified.png` | 标题加圈注、末尾追加正文，无暴露闭标签 |
| `3-detail-after-save.png` | 保存后返回详情页，正文与标题圈注同步，无游离菜单 |
| `4-editor-canvas-reference-loaded.png` | 编辑器画板保存后详情页宝丽来真实加载 |
| `4b-detail-canvas-reference-loaded.png` | 详情页再次画一笔后两张快照并存并真实加载 |
| `5-skip-link-focus.png` | skip-link 聚焦 `main#main` |

## 5. 构建、lint 与其他回归

- `pnpm build`：通过（PPR，11/11 静态页生成）。
- `pnpm lint`：0 error；仅仓库原有 `verify-pager.mjs` 1 条、`verify-phase8.mjs` 2 条 unused-vars warning，未改他域。
- `node scripts/verify-editor-annot.mjs`：23/23。
- `node --import ./scripts/register-ts.mjs scripts/verify-sanitize.mjs`：23/23（五态批注、嵌套、跨空行、未知 annot、style/onclick 剥离、坏 meta）。
- `node scripts/verify-phase12.mjs`：**19/19**，浏览器运行错误 0；测试笔记按唯一前缀 `Phase12 编辑验收` 清理。

## 6. 已知限制与遗留

- 开发模式冷启动 `/note/[uid]` 时，服务端日志仍出现 `Date.now()` unstable value 警告（Phase 10a 已记录来源；本轮未改该范围，生产构建与页面功能不受影响）。
- 画板快照为追加式：多次保存会在正文并存多张宝丽来，不做去重联动。
- 批注跨空行仍受 CommonMark type-7 截断（CLAUDE.md §6.1 既定限制）。

STATUS: DONE
