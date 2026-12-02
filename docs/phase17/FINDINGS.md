# Phase 17 —— 登录 / 评论 / 5 条分页

> 分支:`feature/p17` · dev:`http://localhost:3022`
> 状态:**DONE**(build / lint 通过;未合并)
> 探针脚本:`scripts/probe-phase17.py` ~ `probe-phase17d.py`、`scripts/verify-phase17.py`

---

## 1. 评论契约(全部实测,不是 proto 推测)

### 1.1 评论 = 带 `parent` 的 Memo

| 操作 | 实测写法 | 结果 |
|---|---|---|
| 创建评论 | `POST /api/memos` body `{"content":"...","parent":"memos/<id>"}` | ✅ 200,响应带 `parent` |
| parent 传裸 id | `{"parent":"<id>"}` | ❌ 400 `invalid parent memo name` |
| 创建时省略 visibility | 省略 | ✅ 但默认 **PRIVATE**(只有作者自己可见) |
| 列表 | `GET /api/memos?filter=parent == 'memos/<id>'` | ✅ 返回评论 |
| `?parent=` query | `GET /api/memos?parent=memos/<id>` | ❌ 参数被忽略,返回默认列表 |
| `parent == '<裸 id>'` | CEL | ✅ 200,但得到空数组 |
| 专用端点 | `/api/memos/<id>/comments`、`/api/comments`、`/api/memos/<id>/replies` | ❌ 全部 404 |
| `parent_id` 字段 | CEL | ❌ 400 `undeclared reference to 'parent_id'` |
| `state=ALL` | query | ❌ 400 `"ALL" is not a valid value` |

结论:**列表只能用 CEL `parent == 'memos/<id>'`;创建必须传完整 `memos/<id>`。**

### 1.2 可见性(决定了评论怎么存)

Memos 的列表按**当前身份**裁剪,服务端 PAT 不是「上帝视角」:

| 场景 | 结果 |
|---|---|
| probe 用户 `GET` qoder 的 PRIVATE memo | ❌ 403 permission denied |
| probe 用户评论 qoder 的 PRIVATE memo | ❌ 403(任何 visibility 都不行) |
| probe 用户 `GET` qoder 的 PROTECTED memo | ✅ 200 |
| probe 用户评论 qoder 的 PROTECTED memo | ✅ 200 |
| 评论写 `visibility=PROTECTED` | ✅ qoder 的 PAT **能列出** probe 用户写的评论 |
| 评论写 `PRIVATE`(默认) | ❌ PAT 看不到;只有作者 JWT 看得到 |
| `commentCount` | 按当前身份算,不是全局总数 |

**采用方案**:评论统一用 `PROTECTED` 写入。这样服务端 PAT(游客只读渲染)能看到所有登录用户的评论;作者仍然是评论者本人(JWT)。

### 1.3 登录契约

```
POST /api/auth/signin
body {"passwordCredentials":{"username":"...","password":"..."}}
```

- 成功 200:`{user, accessToken, accessTokenExpireTime}`
- **响应没有 `Set-Cookie`** —— 会话 cookie 由本项目 BFF 自己签发
- `accessTokenExpireTime` 形如 `2026-12-01T09:42:11.070029900Z`(纳秒),JS 解析前截断到毫秒
- 密码错误:HTTP 400 `code:3 "unmatched username and password"`
- JWT 直接当 `Authorization: Bearer` 可用于所有 Memos API
- `POST /api/auth/signout` 返回 200,但**不会让 JWT 立即失效**(实测退出后同一 token 仍能调 `/api/auth/me`)—— 退出靠清 cookie

---

## 2. Session 方案

`src/lib/auth/session.ts`:

- cookie 名:`ll_session`
- 内容:base64url(JSON `{ token, user, expiresAt }`),`user` 只含 `name/username/displayName/avatarUrl/role`
- 属性:`HttpOnly`、`SameSite=Lax`、`Path=/`、生产环境 `Secure`
- 有效期与 Memos JWT 对齐(约 15 分钟),**不做滚动续期**(任务书「续期逻辑从简」)
- 过期/格式错误一律视为未登录
- `safeNext()` 只接受站内相对路径,挡 `//evil.com` 这类开放重定向

三个路由:

| 路由 | 作用 |
|---|---|
| `POST /api/auth/signin` | 转发 Memos 登录;成功写入 HttpOnly cookie;只回展示信息 |
| `POST /api/auth/signout` | 清 cookie(顺手通知 Memos,失败不影响退出) |
| `GET /api/auth/session` | 顶栏用户区读取当前用户;不返回 token |

---

## 3. 写闸门与身份

- `POST /api/memos`、`PATCH/DELETE /api/memos/[uid]`:**必须有 session**,否则 401 `{code:"AUTH_REQUIRED"}`。
- 写操作把 session 里的 JWT 传给 Memos(`client.ts` 的 `CallAuth`),所以笔记/评论的 `creator` 是当前登录用户。
- 读操作(GET)继续用服务端 PAT —— 游客保持只读预览,不设读墙。
- 新建笔记默认 **PROTECTED**(分册内仍为 `SPACE`;显式传 visibility 则尊重):
  共享工作区里,别人以 PRIVATE 写入的笔记连服务端 PAT 都读不到,保存后会从首页消失。PROTECTED 对「已登录的 BFF」可见,游客仍只是只读预览。
- 评论固定 PROTECTED(理由见 1.2)。
- 未登录访问 `/note/new`(含 `?edit=`):服务端守卫带去 `/signin?next=...`,保留 `sample/space/edit` 参数。
- `cacheComponents` 下 `cookies()` 必须在 `<Suspense>` 内读取,所以重定向是**流式的**:HTTP 200 + `<meta http-equiv="refresh">` / `NEXT_REDIRECT`,浏览器会自动跳转(实测已确认)。

---

## 4. 页面与组件

### 登录页 `/signin`

- 官方组件:`Paper`(card stock + 一条顶部胶带)+ `Input` + `Button` + `Kbd`
- 表单:用户名 / 密码 / 回车提示 / 错误文案(系统字体 + 红色,不做手绘)
- 标题与说明全部系统中文栈(§3.1);不提供注册,页脚注明「账户由管理员在 Memos 后台创建」
- 已登录访问 `/signin?next=...` 直接回跳

### 顶栏用户区

- 未登录:`登录` 入口(图标 + 文字,窄屏只留图标),带当前页 `next`
- 已登录:首字符纸贴(圆形、便签黄底、铅笔描边)+ displayName + 退出按钮
- 会话通过 `GET /api/auth/session` 读取(HttpOnly cookie 对 JS 不可见)

### 评论区 `/note/[uid]`

- 独立一张 `Paper stock="index-card"`(正文纸下方),评论之间用手绘虚线 `Separator`
- 作者 = `creator` 经 `/api/users` 映射到 displayName(失败回退 username),时间用等宽数字
- 评论正文走现有 `NoteContent`(Markdown/批注管线)
- 登录者:普通 `textarea`(细实线,遵守 §3.2-5「禁止手绘输入框」)+ 官方 `Button`;`Ctrl/⌘ + Enter` 发送
- 游客:「登录后评论」按钮 → `/signin?next=/note/<uid>`
- 评论按时间正序;同秒创建时按默认倒序翻转,保证最早那条在上
- 评论读失败不阻塞正文(独立 Suspense + 局部错误文案)

---

## 5. 分页

`src/lib/memos/workspace.ts`:`WORKSPACE_PAGE_SIZE` **10 → 5**。
自造 pageToken / `hasNext` 探测逻辑不变;首页实测 5 张笔记卡 + 「下一页」。

---

## 6. 实测结果

`python scripts/verify-phase17.py`:

```
signin 200, cookie ll_session HttpOnly=true, 15 分钟过期
session with cookie -> user; without -> null
guest POST /api/memos -> 401 AUTH_REQUIRED
guest comment -> 401 AUTH_REQUIRED
signed POST note -> 201, creator=当前用户, visibility=PROTECTED
signed comment x2 -> 201, creator=当前用户
PAT 列表能看到两条 PROTECTED 评论
guest note page: 评论可见 + 「登录后评论」,无输入框
signed note page: 评论可见 + 输入框,无游客提示
guest /note/new -> 流式重定向到 /signin?next=...
signed /note/new -> 编辑器
首页:5 个笔记链接 + 下一页
signed /signin -> 流式回跳 next
signout -> session null;之后写操作 401
```

截图 `docs/phase17/shots/`:

| 文件 | 内容 |
|---|---|
| `1-signin.png` | 登录页(Paper + Input + Button + Kbd) |
| `2-topbar-user.png` | 顶栏用户区(首字符纸贴 + displayName + 退出) |
| `3-comments-signed.png` | 评论区(登录态:2 条评论 + 输入框) |
| `4-comments-guest.png` | 评论区(游客态:2 条评论 + 「登录后评论」) |
| `5-pagination-5.png` | 首页 5 条 + 分页条 |
| `5b-pagination-full.png` | 首页整页(备用) |

CDP 抓取时控制台:**0 error / 0 hydration warning**。

截图用的 `p17demo*` 用户与演示笔记/评论已用 `scripts/cleanup-phase17.py` 清理;Memos 现在只剩 `qoder`,无残留测试数据。

---

## 7. 改动文件

**新增**

- `src/lib/auth/session.ts`
- `src/app/api/auth/signin|signout|session/route.ts`
- `src/app/api/memos/[uid]/comments/route.ts`
- `src/app/signin/page.tsx`、`src/app/signin/signin-form.tsx`
- `src/components/note/comment-section.tsx`、`comment-form.tsx`
- `scripts/probe-phase17{,b,c,d}.py`、`verify-phase17.py`、`cleanup-phase17.py`、`shot-phase17.mjs`

**修改**

- `src/lib/memos/client.ts` —— `CallAuth`,登录/用户端点,写调用可带 JWT
- `src/lib/memos/workspace.ts` —— pageSize 5
- `src/app/api/memos/route.ts` —— POST 登录闸门 + 用 JWT 写 + 默认 PROTECTED
- `src/app/api/memos/[uid]/route.ts` —— PATCH/DELETE 登录闸门 + 用 JWT 写
- `src/components/chrome/topbar.tsx` —— 用户区
- `src/app/note/[uid]/page.tsx` —— 挂载评论区(独立 Suspense)
- `src/app/note/new/page.tsx` —— 未登录守卫(保留查询参数)

> `note/[uid]/page.tsx` 与 `note/new/page.tsx` 的两处改动是评论挂载与写闸门的最小集成点,没有触碰 editor / render-extra / toc / shelf-sidebar / timeline-card。

---

## 8. 已知限制(如实记录)

1. **跨用户评论别人 PRIVATE 笔记会被 Memos 403**。这是 Memos 可见性语义,不是前端 bug;界面会显示「没有权限在这张笔记下评论」。共享笔记应以 PROTECTED 创建(本阶段新建笔记已默认如此)。
2. **登录后 15 分钟自动过期,不续期**。长时间编辑到一半会遇到 401,编辑器会显示「请先登录再写笔记」;重新登录即可。这是任务书允许的简化。
3. **评论列表用服务端 PAT 读取**,因此只能看到 PROTECTED + 自己可见的评论;历史遗留的 PRIVATE 评论不会出现在评论区。
4. **评论区依赖 `/api/users` 映射 displayName**;该端点失败时回退显示 username,不影响评论主体。
5. **流式重定向**:`/note/new` 守卫与已登录 `/signin` 回跳是 200 + meta refresh,不是 307;这是 `cacheComponents` + `cookies()` 在 Suspense 内的结果,浏览器行为正确。
6. 评论删除沿用现有 `DELETE /api/memos/[uid]`(登录后按 Memos 权限执行),没有新增评论专属的 ⋯ 菜单(任务书:沿用管理员既有能力)。
