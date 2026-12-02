# Phase 29 —— 阅读态净化 + 管理动作权限门禁

> 分支:`feature/p29` · dev:`http://localhost:3034`
> 状态:**DONE**(build / lint 通过;未合并)
> 验收脚本:`scripts/verify-phase29.mjs`(CDP,14 项断言全绿)

---

## 1. 任务一:阅读态不再能「画一笔」

**问题**:详情页 `NoteActions` 里的 `NoteCanvas` 保存时调用 `appendCanvasReference`,
把 `![画板](/file/attachments/...)` 追加进笔记正文 —— 任何读者在详情页画一笔,
都会改写别人的笔记。

**修法**:从详情页移除画一笔入口(`src/components/note/note-actions.tsx`),
操作区只剩「分享图」。编辑器工具栏的 `NoteCanvas`(插图入正文的既有流程)原样保留,
`note-canvas` 组件本身未动。

**效果**:
- 详情页正文里不再出现「画一笔」按钮(普通用户 / 作者 / ADMIN 三种视角均验证);
- 历史笔记里已写入的画板图片继续正常渲染(只是不能再新增);
- 切换登录身份后,页面顶部标题区与正文都不再出现该入口。

---

## 2. 任务二:管理动作权限门禁

### 2.1 规则

| 身份 | 置顶 / 移至分册 / 归档 / 删除 | 编辑(详情页 ⋯) | ⋯ 入口 |
|---|---|---|---|
| ADMIN | ✅ | ✅ | 显示 |
| 笔记作者本人(USER) | ✅ | ✅ | 显示 |
| 已登录普通用户,看别人笔记 | ❌ | ❌ | **整组隐藏**(图钉 + ⋯ 都不渲染) |
| 游客(未登录) | ❌ | ❌ | 整组隐藏 |

菜单里没有任何「纯只读项」可留,所以非管理身份直接不渲染图钉和 ⋯,而不是给一个空菜单。

### 2.2 实现(`src/components/shelf/note-menu.tsx`)

调用方(`TimelineCard` / 详情页)只传 `noteId` 与状态,没有 `creator`;本阶段文件所有权
限定只能改本文件,因此组件自己判定:

1. `GET /api/auth/session` 取当前 `{ name, role }`;模块级缓存 30 秒 + in-flight 去重,
   一页 5 张卡只发一次。
2. `role === "ADMIN"` → 直接放行。**管理员不请求笔记详情**,所以管理员视角零额外请求、
   也不会出现「先闪出菜单再消失」。
3. 非 ADMIN → `GET /api/memos/<id>` 取 `creator`,与 `session.user.name` 精确比较
   (`users/<username>`)。creator 按 noteId 缓存,同一张卡只取一次。
4. 判定期间渲染**等尺寸透明占位**(卡片是两个 44px 触控盒,详情页一个 28px),
   避免动作区在判定前后让标题行抖动。
5. 取 session / creator 失败时 fail-closed:按「无权限」处理,不显示管理动作。

### 2.3 门禁只在前端,服务端权威仍是 Memos

本阶段没有改 API 路由(所有权归 p27)。BFF 写接口仍只校验「已登录」,
真正的权限由 Memos 以当前用户 JWT 执行 —— 即普通用户即使绕过 UI 直接发 PATCH,
也会被 Memos 按它自己的权限规则拒绝或记录在其名下。UI 门禁解决的是「不误导用户」。

---

## 3. 验收结果

`node scripts/verify-phase29.mjs`(dev 3034,CDP,临时创建 `p29demo*` 普通用户,
结束后删除用户与演示笔记):

```
PASS 详情页无「画一笔」(普通用户看他人)
PASS 详情页保留「分享图」
PASS 非作者普通用户:详情 ⋯ 隐藏
PASS 非作者普通用户:详情无图钉
PASS 作者本人:详情 ⋯ 可见
PASS 作者本人菜单含 编辑/移至分册/归档/删除
PASS 作者本人详情也无「画一笔」
PASS 普通用户首页:只有自己的卡有管理动作   (5 张卡 / 1 个 ⋯ / 1 个图钉)
PASS ADMIN:详情 ⋯ 可见
PASS ADMIN:详情菜单完整
PASS ADMIN:详情无「画一笔」
PASS ADMIN:首页每张卡都有图钉 + ⋯         (5 张卡 / 5 个 ⋯ / 5 个图钉)
PASS 无 console error(忽略既有 dev 冷预渲染警告)
PASS 无 hydration 警告
```

### 截图 `docs/phase29/shots/`

| 文件 | 内容 |
|---|---|
| `1-detail-other-user-no-actions.png` | 普通用户看他人笔记:纸底操作区只剩「分享图」,无「画一笔」、无 ⋯ |
| `2-detail-author-menu.png` | 作者本人看自己的笔记:⋯ 菜单含 编辑 / 移至分册 / 归档 / 删除 |
| `3-home-nonadmin.png` | 普通用户首页:只有自己的卡有图钉 + ⋯,别人的卡没有 |
| `4-detail-admin-menu.png` | ADMIN 看同一条他人笔记:⋯ 菜单完整 |
| `5-home-admin.png` | ADMIN 首页:每张卡都有图钉 + ⋯ |

---

## 4. 已知限制(如实记录)

1. **既有 dev 冷预渲染警告未修**:`Route "/note/[uid]": unstable value Date.now()`
   自 Phase 9c/10a 起记录,非本阶段范围,生产构建不出现;验收脚本显式忽略该条。
2. **权限判定依赖一次额外 GET**:非 ADMIN 用户在每个 noteId 上多一次
   `GET /api/memos/<id>`(按 noteId 缓存)。这是「调用方不传 creator + 文件所有权限制」
   下的取舍;若后续允许改调用方,应改为传 `creator` prop,删掉这层自取。
3. **会话缓存 30 秒**:切换账号后若未整页刷新,极端情况下最多 30 秒内仍按旧身份判定;
   顶栏退出/登录都会触发导航或 `router.refresh()`,实际不可见。
4. **管理员对所有人的笔记都有管理动作**:按需求「ADMIN(或笔记作者本人)」实现,
   不是「只有作者」。
5. **门禁是 UI 层**:见 §2.3;服务端写权限仍由 Memos 的 JWT 身份决定。
6. **笔记详情获取失败时 fail-closed**:非 ADMIN 会自动隐藏管理动作,而不是报错。

---

## 5. 改动文件

**修改**

- `src/components/note/note-actions.tsx` —— 移除 NoteCanvas 入口与 import,更新注释
- `src/components/shelf/note-menu.tsx` —— 新增 `useNotePermission`(session + creator)、
  等尺寸占位、只读时整组隐藏

**新增**

- `scripts/verify-phase29.mjs` —— 14 项 CDP 验收 + 截图 + 测试数据清理
- `docs/phase29/FINDINGS.md`、`docs/phase29/shots/*`
