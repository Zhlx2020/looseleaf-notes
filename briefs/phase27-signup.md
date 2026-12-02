# 任务书:Phase 27 开放注册 + 管理权限收敛(用户明确要求)
你是 p27。先读 CLAUDE.md、docs/phase17/FINDINGS.md(p17 鉴权体系)。
## 用户要求
开放注册(朋友自助开号),但**注册者只能是普通用户,禁止任何管理权限**。
## 任务
### 1. 注册
- `/signup` 页(官方组件:Paper/Input/Button/kbd),与 /signin 互链
- `POST /api/auth/signup`:BFF 用 PAT 调 Memos `POST /api/users` 创建账号,**role 硬编码 USER**(入参忽略任何 role 字段);用户名校验(3-32,字母数字下划线,去重),密码长度校验;成功后自动登录(走 p17 的 session 签发)并回首页
- 简单限流(同 IP 每分钟 ≤5 次,内存 Map 即可)
### 2. 管理权限收敛(关键,配套注册必须同时做)
- 审查全部 BFF 写路由的鉴权来源:分册 CRUD(`/api/spaces*`)目前走 PAT——**改为必须 ADMIN session**(读列表可放宽到登录用户;增删改分册仅 ADMIN);普通 session 调用返回 403
- `/api/memos` 写路由已是 session(p17),确认普通用户只能写/删**自己的**笔记与评论(Memos 服务端天然约束,验证之)
- PAT 只允许用于:服务端渲染读、附件代理、注册/登录转发;不得作为客户端可触发的管理写路径
### 3. 验证(必须逐条证明)
- 注册新账号 A → 登录 → 写笔记/评论成功
- A 的 session 调 `DELETE /api/spaces/<任意>` → **403**
- A 的 session 调 `PATCH/DELETE` 划走别人(admin)的笔记 → 被拒
- admin(qoder)登录 → 分册管理正常
- 截图 + FINDINGS 记录每条结果
## 文件所有权
只许改/建:src/app/signup/**(新)、src/app/api/auth/**(新 signup)、src/app/api/spaces/**、src/components/chrome/(登录/注册入口)、src/lib/auth/**。
不许碰:editor、render-extra、note 页、shelf 组件、timeline、CLAUDE.md。
## 交付
分支 feature/p27;build/lint;截图 docs/phase27/shots/;FINDINGS STATUS: DONE;dev 3032;不合并
