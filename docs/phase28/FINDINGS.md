# Phase 28 FINDINGS —— 删除/重命名分册弹框层叠修复

日期:2026-12-01 · 分支:`feature/p28` · worktree:`app-p28` · dev server:**3033**(未合并)

用户反馈「删除分册,弹框有问题」。复现结果与任务书一致:只有一条「删除分册」白条从
两张笔记卡的缝隙里露出一小截,全屏遮罩完全不可见。`pnpm build` 通过、`pnpm lint`
0 error(仅 `scripts/` 里 5 条既有 warning)。真实鼠标路径 17/17 断言通过。
追加任务「管理入口按角色收拢」同理 12/12 通过(详见 §5)。

---

## 1. 根因(已核实)

`DeleteBookDialog` / `RenameBookDialog` 由 `ShelfSidebar` 直接渲染在 `<nav>` 内:

- `nav` 是 `position: sticky` —— **sticky 会创建层叠上下文**;
- 每张纸签的 `Paper` 又是 `isolate`(另一个层叠上下文);
- 对话框虽然写的是 `fixed inset-0 z-(--ll-z-overlay)`,但 `z-index: 1000` **只在 nav
  这个层叠上下文内部有效**。nav 本身在层叠顺序里排在后面的笔记卡之前,于是遮罩被
  笔记卡整张盖住,只有恰好落在卡与卡空隙处的面板边缘露出来。

与 phase8 `note-menu` 的「菜单被卡片 overflow 裁掉」是同一类问题,解法相同:
**portal 到 body**,让对话框脱离任何局部层叠上下文。

## 2. 修改(只动一个文件)

`src/components/shelf/shelf-sidebar.tsx`:

1. **`DialogFrame` 用 `createPortal(…, document.body)` 渲染。**
   `DeleteBookDialog` 与 `RenameBookDialog` 共用这个外壳,一处修改两者同时生效。
   z-index 保持 `z-(--ll-z-overlay)`(1000),与 phase8 删除笔记确认框一致 ——
   portal 到 body 后它就是全页最高层,无需再抬。
   两个对话框只在用户点击后挂载(`dialog` 初始为 `null`),SSR 不会执行到 portal。
2. **焦点归还。** 菜单项点击后菜单即关闭、菜单项节点卸载,直接记住它会指向已消失的
   节点。因此 `TabMenu` 在调用 `onRename` / `onDelete` 前先把焦点移回 ⋯ 触发按钮;
   `ShelfSidebar.openDialog` 在打开瞬间记录 `document.activeElement`,
   `dialog` 从非空回到 `null` 时(且不是首次挂载)把焦点还给该按钮。
   Esc 关闭逻辑保持原样(`DialogFrame` 的 keydown 监听)。

未改其他任何源码;`src/components/ui/**`、`src/lib/ink/**` 未动。

## 3. 实测(CDP 真实鼠标坐标点击,1440×1000)

路径:`点分册 ⋯ →「删除分册」→ 断言 → Esc → 验焦点 → 再走一遍「重命名」`。

| 验收点 | 修复前(:3000 master) | 修复后(:3033) |
|---|---|---|
| 对话框是 `body` 直接子节点 | ❌ `false`(在 `nav` 内) | ✅ `true` |
| 遮罩铺满视口 | — | ✅ rect `0,0 1430×1000`(视口 1440,差 10px 为滚动条) |
| 遮罩半透明压暗 | — | ✅ `oklab(0 0 0 / 0.4)` |
| z-index | — | ✅ `1000` |
| 面板居中 | — | ✅ 384×182,中心 715 ≈ 内容区中心 |
| 视口中心 `elementFromPoint` 命中对话框 | — | ✅ 命中面板 |
| 笔记卡被遮罩压住(而非盖住面板) | ❌ 命中卡片 | ✅ 命中遮罩 |
| Esc 关闭 | ✅ | ✅ |
| 关闭后焦点归还 ⋯ 触发按钮 | — | ✅ `aria-label="管理分册 …"` |
| 重命名对话框 portal / 居中可见 / 焦点归还 | — | ✅ 同上 |

浏览器控制台无未捕获异常;仅排除一条既有的 dev 预渲染告警
(`unstable value Date.now() while prerendering`,master 同样存在,与本次改动无关)。

## 4. 截图(`docs/phase28/shots/`)

| 文件 | 内容 |
|---|---|
| `before/delete-dialog.png` | master(:3000)复现:面板只从两卡缝隙露出「删除分册」白条,无遮罩 |
| `before/rename-dialog.png` | master 复现:重命名面板同样被笔记卡盖住 |
| `delete-dialog.png` | 修复后:全屏遮罩 + 居中严肃确认框,底下卡片全部变暗 |
| `rename-dialog.png` | 修复后:全屏遮罩 + 居中重命名框,输入框自动聚焦 |

> 仓库根目录的 `docs/repro-book-delete.png` 是主控最初的复现图,与
> `shots/before/delete-dialog.png` 互相印证。

## 5. 追加任务:管理入口按角色收拢(UI 层)

**要求**:非 ADMIN 用户不该看到管理入口 —— 隐藏「＋ 新分册」与分册签上的
「管理分册 ⋯」(含重命名/删除分册);点签导航不受影响。

### 5.1 实现(仍在 `shelf-sidebar.tsx`)

- 新增 `useIsAdmin()`:`GET /api/auth/session`(`cache: "no-store"`)取
  `user.role`,`String(role).toUpperCase() === "ADMIN"`。
  **初值与请求失败一律按非管理员处理** —— 未登录 / 加载中 / 失败都不显示管理入口,
  避免普通用户先看到再消失的闪烁;SSR 与首帧客户端一致(`false`),无 hydration 差异。
- 分册签:仅 ADMIN 才向 `ShelfTab` 传 `onRename` / `onDelete`。`hasMenu` 因此为 false,
  ⋯ 按钮与右侧 48px 留白一起消失;签自身的 `onClick → goto(view)` 原样保留。
- 新建入口:`{isAdmin && creating}` / `{isAdmin && !creating}` 两个条件块,
  表单与「＋ 新分册」按钮都只在 ADMIN 下渲染。

### 5.2 实测(真实会话 + 真实鼠标坐标,1440×1000)

ADMIN 会话由 PAT + `/api/auth/me` 铸造;普通用户经 Memos 管理 API 临时创建,
走 BFF `/api/auth/signin` 拿真实 `ll_session` cookie,收尾删除账号。

| 验收点 | ADMIN | USER |
|---|---|---|
| `/api/auth/session` 返回角色 | ✅ `ADMIN` | ✅ `USER` |
| 「＋ 新分册」 | ✅ 可见 | ✅ 不可见 |
| 分册签「管理分册 ⋯」 | ✅ 可见 | ✅ 不可见 |
| 分册签本身 | ✅ 可见 | ✅ 可见 |
| 点分册签导航 | — | ✅ URL `?view=<id>`,`aria-current="page"` |
| 控制台未捕获异常 | ✅ 无 | ✅ 无(排除既有 `Date.now()` 预渲染告警) |

12/12 断言通过。

### 5.3 截图(`docs/phase28/shots/`)

| 文件 | 内容 |
|---|---|
| `admin-sidebar.png` | 顶栏 Qoder Dev(ADMIN):每张分册签右侧有 ⋯,底部有「＋ 新分册」 |
| `user-sidebar.png` | 顶栏 p28 普通用户(USER):分册签无 ⋯,底部无「＋ 新分册」,签仍可点 |

> 角色判定严格按任务口径 `role === "ADMIN"`。本实例的 PAT 账号角色为 `ADMIN`,
> 临时创建的对照账号为 `USER`。

## 6. 文件所有权自查

改动仅限任务书允许的文件:

- `src/components/shelf/shelf-sidebar.tsx`

CDP 验收探针放在系统临时目录执行,**未向仓库新增脚本**(沿用 p25 做法)。
未触碰 p27 正在改的 `/api/spaces` 及任何 API。

STATUS: DONE
