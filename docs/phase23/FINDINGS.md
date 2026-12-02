# Phase 23 FINDINGS —— 空分册「写下第一张」落错册修复

日期:2026-12-01 · 分支:`feature/p23` · worktree:`app-p23` · dev server:**3028**(未合并)

## 1. 问题与根因

用户实测:进入「手绘笔记」分册 → 空态页点「写下第一张」→ 保存后笔记**没有出现在该分册**。

根因(实测确认):

- `src/components/timeline-empty.tsx` 的「写下第一张」链接**写死** `/note/new?sample=1`,不带分册上下文。
- 时间线的 `NewNoteCard` 在 Phase 15 已经会把当前分册拼成 `?space=spaces/<uuid>`(见 `new-note-card.tsx`),
  但空态组件 `TimelineEmpty` 只收到 `query` / `bookTitle`,拿不到 `view`,于是漏掉了这条链路。
- 编辑器 `?space=` 的处理本身是对的:它会把 `space` 交给新建接口,保存后回跳 `/?view=<分册>`;
  断掉的只是「空态 → 编辑器」这一跳。

## 2. 修复

| 文件 | 改动 |
|---|---|
| `src/app/page.tsx` | `WorkspaceContent` 的空态分支把 `view` 传给 `TimelineEmpty`(`<TimelineEmpty query bookTitle view />`) |
| `src/components/timeline-empty.tsx` | 新增 `view` prop;按 `NewNoteCard` **同一套逻辑**拼 href:分册视图 → `/note/new?sample=1&space=spaces/<uuid>`;全部 / 散页 / 归档 → `/note/new?sample=1` |

```ts
// timeline-empty.tsx
const isBook = !!view && view !== "all" && view !== "loose" && view !== "archive";
const newHref = isBook
  ? `/note/new?sample=1&space=${encodeURIComponent(`spaces/${view}`)}`
  : "/note/new?sample=1";
```

搜索态沿用同一判断:在分册内搜索无命中时,「写下第一张」同样落进当前分册。

## 3. CDP 真实路径验证(`scripts/verify-phase23.mjs`,12/12 通过)

路径不是直接调用 API,而是无头 Chrome 走真实点击:

1. 建一个空分册(`POST /api/spaces`);
2. **修复前实例**(master,`:3000`,共享同一 Memos 库)打开 `/?view=<id>` → 空态「写下第一张」href 为
   `/note/new?sample=1`,**复现 bug**;
3. **修复后实例**(`:3028`)打开同一分册 → href 为
   `/note/new?sample=1&space=spaces%2F<uuid>`;
4. 真实鼠标点击「写下第一张」→ 编辑器 URL 带 `space=` → 写入内容 → 点 `#editor-save`;
5. 自动回跳 `/?view=<id>`,列表出现新笔记(标题即写入的 `# p23落册验收 …`);
6. API 断言:新笔记 `space === spaces/<id>`、`visibility === "SPACE"`,且不在散页视图;
7. 收尾删除测试笔记与分册(复查残留为 0)。

实测输出:

```
PASS 修复前:空态链接不带分册上下文(bug 复现) — /note/new?sample=1
PASS 修复后:空态「写下第一张」带分册上下文 — /note/new?sample=1&space=spaces%2F<uuid>
PASS 编辑器收到分册上下文 — ?sample=1&space=spaces%2F<uuid>
PASS 保存后回跳到该分册视图 — /?view=<uuid>
PASS 新笔记出现在该分册列表(真实渲染) — {"heading":"p23空册…","hasMarker":true}
PASS API:新笔记 space 字段正确(SPACE) — {"space":"spaces/<uuid>","visibility":"SPACE"}
PASS 没有误落散页
12/12 passed
```

## 4. 截图(`docs/phase23/shots/`)

| 文件 | 内容 |
|---|---|
| `01-before-empty-book.png` | **修复前**(`:3000` master):空分册空态,「写下第一张」链接不带 space |
| `02-after-empty-book.png` | **修复后**(`:3028`):同一分册空态,链接已带 space |
| `03-after-saved-in-book.png` | 保存后回跳该分册:新笔记出现在列表,侧栏分册计数 0 → 1 |

## 5. 已知既有问题(非本次引入,如实记录)

登录态访问 `/note/new` 时,dev 控制台会出现一条:

```
Error: Route "/note/new": Next.js encountered the unstable value `Date.now()` while prerendering.
    at getSession (src/lib/auth/session.ts)
```

来自 Phase 17 的 `getSession()`:`expiresAt <= Date.now()` 在 dev 预渲染阶段被 Next 判为不稳定值。
**master(`:3000`)同一份 `src/lib/auth/session.ts` 行为一致**,与本次改动无关;`pnpm build` 通过、
不影响功能(仅 dev 提示,截图中的 "N Issue" 浮标已在交付截图前移除)。留待后续阶段统一处理。

## 6. 质量门与文件所有权

- `pnpm build` ✅ 通过;`pnpm lint` ✅ 0 error(仅 `scripts/` 既有 5 条 unused-vars warning)。
- 改动范围:仅 `src/components/timeline-empty.tsx`、`src/app/page.tsx`(WorkspaceContent 渲染处)。
  新增验证脚本 `scripts/verify-phase23.mjs` 与本文档。
- **未碰**:editor、new-note-card、shelf、timeline-card、render-extra、CLAUDE.md,以及 vendored
  `src/components/ui/**`、`src/lib/ink/**`。

STATUS: DONE
