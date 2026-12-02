# Phase 27 —— 开放注册 + 管理权限收敛

> 分支:`feature/p27` · dev:`http://localhost:3032`
> 状态:**DONE**(build / lint 通过;未合并;逐条越权验证 40/40 PASS)
> 探针:`scripts/probe-phase27.py`、`probe-phase27b.py`
> 验证:`scripts/verify-phase27.py` · 截图:`docs/phase27/shots/`

---

## 1. 用户要求与红线

开放注册(朋友自助开号),但**注册者只能是普通用户,禁止任何管理权限**。

红线落实到两处:

1. **建号 role 硬编码**:`src/lib/auth/signup.ts` 的 `createRegularUser` 永远只发
   `role: "USER"`;`/api/auth/signup` 从请求体里**不读取**任何 `role` / `isAdmin` 字段。
2. **管理写路径必须 ADMIN session**:分册增删改不再只靠服务端 PAT,而是先过
   `requireAdmin()`,且角色以 **Memos 返回的 role** 为准(不是 cookie 里的)。

---

## 2. 实测契约(全部来自真实响应)

`scripts/probe-phase27.py`:

| 操作 | 结果 |
|---|---|
| `POST /api/users`(管理员 PAT)body `{username,password,role}` | ✅ 200,扁平 User;`role` 按传入值落库 |
| 重名 | 409 `{code:6, message:"username is already in use"}` |
| 弱密码 `"123"` | ✅ 200 —— **Memos 不校验密码强度**,必须由我们做 |
| 非法用户名 `"a b!"` | 400 `{code:3, message:'invalid username "a b!"'}` |
| 新账号 JWT 写自己的笔记 / 评论 | ✅ 200,`creator` 是本人 |
| 新账号 PATCH 管理员笔记 | 403 `{code:7, message:"permission denied"}` |
| 新账号 DELETE 管理员笔记 | 403 `{code:7, message:"permission denied"}` |
| 新账号 GET 分册列表 | ✅ 200(分册对登录用户可见) |
| 新账号 POST 分册 | ✅ 200 —— **Memos 的分册模型是「谁建谁是该 space 的 admin」**,普通用户能建自己的分册 |
| 新账号 PATCH / DELETE 非本人分册 | 404 `space not found`(Memos 不暴露存在性) |

`scripts/probe-phase27b.py`:

| 操作 | 结果 |
|---|---|
| `PATCH /api/users/<u>?updateMask=role` | ✅ 200,role 可 USER ↔ ADMIN |
| `DELETE /api/users/<u>` | ✅ 200(需先退出所有分册) |

结论:**Memos 对「笔记」的属主约束是可靠的(403),但对「分册」只按 space 成员身份约束,
普通用户仍能建自己的分册。** 所以 BFF 必须有意识地比 Memos 更严:本应用里分册增删改
只对全局 ADMIN 开放,与 space 成员身份无关。

---

## 3. 实现

### 3.1 注册

新增:

- `src/app/signup/page.tsx` / `signup-form.tsx` —— 官方 `Paper` + `Input` + `Button` + `Kbd`,
  与 `/signin` 同构;标题/正文系统字体,不手绘(§3.1);页脚如实写明「注册账号是普通成员」。
- `src/app/api/auth/signup/route.ts`:
  1. 同 IP 每分钟 ≤ 5 次(内存滑动窗口,`src/lib/auth/rate-limit.ts`)
  2. 用户名校验:3-32 位 `[A-Za-z0-9_]`;密码 8-128 位
  3. PAT 调 Memos 建号,**role 硬编码 USER**
  4. 复用 p17 的 `signInWithPassword` + `encodeSession`,签发 HttpOnly `ll_session`,自动登录
  5. 重名 → 409;参数错 → 400;限流 → 429 + `Retry-After`
- `src/lib/auth/signup.ts` —— 校验规则 + `createRegularUser`(唯一与建号权限相关的代码)。

互链:

- `/signin` 页脚「还没有账号?现在注册」→ `/signup`(保留 `next`)
- `/signup` 页脚「已有账号?去登录」→ `/signin`(保留 `next`)
- 顶栏游客区新增「注册」入口(`sm+` 显示文字,窄屏隐藏以免挤压搜索框)

### 3.2 管理权限收敛

新增 `src/lib/auth/guard.ts`:

- `requireUser()` —— cookie 有 session,且 JWT 经 Memos `GET /api/auth/me` 校验有效
- `requireAdmin()` —— 在 `requireUser()` 之上,**以 Memos 返回的 `role` 判定**,非 ADMIN → 403

**为什么必须回源校验:Memos 的 `ll_session` 是未签名的 base64url(JSON)。**
如果只信 cookie 里的 `user.role`,任何人手工构造一个 `role: "ADMIN"` 的 cookie,
分册写路由(底层用管理员 PAT)就会真的执行管理员操作。回源校验后:
伪造 cookie 的 token 无效 → 401;即使 cookie 写 ADMIN,普通用户的真实 role 仍是 USER → 403。

路由改动:

| 路由 | 之前 | 现在 |
|---|---|---|
| `GET /api/spaces` | 无鉴权(PAT 读) | 登录用户(401 游客) |
| `POST /api/spaces` | 无鉴权(PAT 写) | **ADMIN session**,否则 403 |
| `PATCH /api/spaces/[uid]` | 无鉴权(PAT 写) | **ADMIN session**,否则 403 |
| `DELETE /api/spaces/[uid]` | 无鉴权(PAT 写 + 移笔记) | **ADMIN session**,否则 403 |

### 3.3 笔记写路由(p17 已有,本阶段只验证不改)

`POST /api/memos`、`PATCH/DELETE /api/memos/[uid]`、`POST /api/memos/[uid]/comments`
都用 **session 里的用户 JWT** 调 Memos,笔记/评论的 `creator` 是本人;
Memos 对非属主的 PATCH/DELETE 返回 403。验证见 §4-7。

### 3.4 PAT 使用审计

| 用途 | 位置 | 是否符合「PAT 只用于服务端渲染读 / 附件代理 / 注册登录转发」 |
|---|---|---|
| 服务端渲染读(首页/详情/评论列表/标签) | `workspace.ts`、各 Server Component | ✅ |
| 附件下载代理 | `src/app/file/attachments/[uid]/route.ts` | ✅ |
| 注册建号 | `src/lib/auth/signup.ts` | ✅(新) |
| 登录转发 | `/api/auth/signin`(登录本身不需要 PAT) | ✅ |
| 分册读列表 | `/api/spaces` GET,需登录 session | ✅ |
| 分册增删改 | `/api/spaces*`,需 ADMIN session 校验后才用 PAT | ✅(新) |
| 编辑器插图 / 画板保存(Server Action) | `src/components/note/upload-image.ts`、`src/lib/canvas/actions.ts` | ⚠️ 见 §6 已知限制 |

---

## 4. 逐条验证(`scripts/verify-phase27.py`,40/40 PASS)

### 注册与身份

| # | 断言 | 结果 |
|---|---|---|
| 1 | 注册请求注入 `role:"ADMIN"` / `isAdmin:true` | 201,**返回 user.role=USER** |
| 2 | 用管理员 PAT 查 Memos 真实用户表 | A 的真实 role=**USER** |
| 3 | 注册响应签发 `ll_session`,`GET /api/auth/session` | role=USER |
| 4 | A 写笔记 | 201,`creator=users/A` |
| 5 | A 写评论 | 201,`creator=users/A` |
| 6 | A 删除自己的评论 / 笔记 | 200 / 200 |

### 越权(核心)

| # | 断言 | 结果 |
|---|---|---|
| 7 | A `GET /api/spaces` | 200 |
| 8 | A `POST /api/spaces` | **403 FORBIDDEN** |
| 9 | A `PATCH /api/spaces/<qoder 的分册>` | **403**,分册仍存在 |
| 10 | A `DELETE /api/spaces/<qoder 的分册>` | **403**,分册仍存在 |
| 11 | 伪造 `ll_session`(role=ADMIN, token 无效)`DELETE` 分册 | **401**,分册仍存在 |
| 12 | 伪造 cookie `POST` 分册 | **401** |
| 13 | A `PATCH` 管理员笔记 | 被拒(HTTP 400,上游 Memos 403 code 7),**内容未变** |
| 14 | A `DELETE` 管理员笔记 | 被拒,**笔记仍存在** |
| 15 | 游客 `GET/POST /api/spaces` | 401 / 401 |

### 管理员正常路径

| # | 断言 | 结果 |
|---|---|---|
| 16 | qoder(PAT 校验为 ADMIN)建 / 改名 / 删分册 | 201 / 200 / 200 |
| 17 | 临时 ADMIN 账号走正常 `/api/auth/signin` 登录 | role=ADMIN |
| 18 | 临时 ADMIN 建 / 改名 / 删分册 | 201 / 200 / 200 |

> qoder 的密码不在仓库里,无法用密码登录。验证时用 qoder 的管理员 PAT 构造 session
> cookie(guard 会向 Memos 回源校验 token,所以这不是伪造角色),等价于「以 qoder
> 管理员凭据登录」。另建了一个临时 ADMIN 账号完整走了一遍密码登录流程,测试后删除。

### 参数校验与限流

| # | 断言 | 结果 |
|---|---|---|
| 19 | 重名注册 | 409「这个名字已经被占用了」 |
| 20 | 弱密码 `123` | 400「密码至少 8 位」 |
| 21 | 非法用户名 `a b!` | 400「只能包含字母、数字和下划线」 |
| 22 | 同 IP 第 6 次注册 | 429 + `Retry-After`(前 5 次 400,第 6 次 429) |

测试账号 / 笔记 / 分册已在 `finally` 中清理;`scripts/cleanup-phase27.py` 清掉了
探针遗留(清理后 `GET /api/users` 已无 `p27*` 账号)。

---

## 5. 截图

| 文件 | 内容 |
|---|---|
| `shots/1-signup.png` | 注册页(Paper + 三个 Input + Button + Kbd,页脚「普通成员」说明) |
| `shots/2-signin.png` | 登录页(页脚「现在注册」互链) |
| `shots/3-topbar-guest.png` | 顶栏游客区:`登录` + `注册` 入口 |
| `shots/4-signup-mobile.png` | 注册页 390px 窄屏 |

CDP 抓取时控制台:**0 error / 0 hydration warning**。

---

## 6. 已知限制(如实记录)

1. **Memos 403 在笔记写路由上被映射成 HTTP 400**。`client.ts` 的 `statusFor` 只对
   code 5/16 做了专门映射,code 7(permission denied)落到「上游 4xx → 400」。
   越权确实被拒绝(Memos 侧 403),只是状态码语义不够准。`src/lib/memos/client.ts`
   不在本阶段文件所有权内,未改;建议后续把 code 7 映射为 403。
2. **普通用户仍能看到分册的 ⋯ 菜单**。`src/components/shelf/shelf-sidebar.tsx` 不在
   本阶段可改范围,菜单没有按角色隐藏;点击后由 BFF 返回 403(不会造成越权,只是
   交互上多一次失败)。后续可在页面层按 session.role 隐藏增删改入口。
3. **编辑器插图 / 画板保存的 Server Action 使用 PAT 写 memo**:
   `uploadNoteImage` / `saveDrawing` / `deleteDrawing` 内部用 PAT 调
   `GET/PATCH /api/memos`。它们是客户端可触发的 Server Action,理论上绕过了
   「写操作必须用当前用户 JWT」的约定;这两个文件(editor / note 组件)不在本阶段
   文件所有权内,未改动。**建议下一阶段改为把 session JWT 传入这些 action**,
   或在 action 内做 `requireUser()` + 属主校验。
4. **PAT 会话只用于验证**:验证脚本用 PAT 构造 qoder 的 session 仅作为测试手段;
   生产行为仍然是「用户密码登录 → Memos JWT → session cookie」。
5. 限流是单进程内存 Map,进程重启清零;多实例部署需要换共享存储(当前单机自托管,可接受)。

---

## 7. 改动文件

**新增**

- `src/lib/auth/guard.ts`
- `src/lib/auth/rate-limit.ts`
- `src/lib/auth/signup.ts`
- `src/app/api/auth/signup/route.ts`
- `src/app/signup/page.tsx`、`src/app/signup/signup-form.tsx`
- `docs/phase27/FINDINGS.md`、`docs/phase27/shots/*`
- `scripts/probe-phase27.py`、`probe-phase27b.py`、`verify-phase27.py`、`cleanup-phase27.py`、`inspect-phase27.py`、`shot-phase27.mjs`

**修改**

- `src/app/api/spaces/route.ts` —— GET 需登录;POST 需 ADMIN
- `src/app/api/spaces/[uid]/route.ts` —— PATCH / DELETE 需 ADMIN
- `src/app/signin/page.tsx` —— 页脚互链到 `/signup`
- `src/components/chrome/topbar.tsx` —— 游客区新增「注册」入口

未触碰:editor、render-extra、note 页、shelf 组件、timeline、CLAUDE.md。
