# Phase 36 —— Server Action 权限漏洞修复(安全)

> 分支:`feature/p36` · dev:`http://localhost:3041`
> 状态:**DONE**(build / lint 通过;23/23 越权与正常路径断言 PASS;未合并)
> 探针:`scripts/probe-phase36.py` · 验证:`scripts/verify-phase36.py`
> 原始输出:`docs/phase36/verify-output.txt`

---

## 1. 漏洞

`src/components/note/upload-image.ts` 与 `src/lib/canvas/actions.ts` 是 `"use server"`
模块。Next 的 Server Action 本质上是一个**浏览器可直接 POST 的端点**
(`Next-Action: <id>`),不依赖页面上的按钮是否可见。

修复前这些动作:

- 没有 `getSession()`,未登录也能调用;
- 内部用 `getMemo/updateMemo/uploadAttachment` 走**服务端管理员 PAT**;
- 因此任何人只要知道/枚举 memo id,就能以管理员身份改**任意用户笔记**的
  `attachments` / `content`,完全绕过 Phase 17 / 27 建立的「写操作 = 当前用户 JWT」
  与归属约束。
- 另外 `appendCanvasReference` 也被导出成 Server Action —— 它直接改 memo 正文,
  等于多暴露一个「改任意笔记正文」的入口。

---

## 2. 修复

### 2.1 统一写闸门 `requireWriter`

两个文件各有一个同名内部函数(文件所有权只允许改这几个文件,没有新增共享模块):

1. `getSession()`;无 session → `AUTH_REQUIRED:请先登录`
2. `getMe(session.token)` —— **身份与 role 以 Memos 返回为准**,不信 cookie。
   `ll_session` 是未签名 base64url(JSON),`user.role` / `user.name` 都能伪造
   (Phase 27 已确认)。
3. `getMemo(noteId, { token: session.token })` —— 读也走当前用户 JWT,
   可见性由 Memos 裁剪;Memos 的 401 → `AUTH_REQUIRED`,403 → `FORBIDDEN`。
4. 归属校验:`memo.creator === user.name` 或 `user.role === "ADMIN"`,否则
   `FORBIDDEN:没有权限修改这张笔记`。
5. 后续 `uploadAttachment` / `updateMemo` 全部传 `{ token }`,不再用 PAT 写。

### 2.2 读路径

`loadDrawing` 同样要求 session,`getMemo` 用用户 JWT;只有**附件下载**继续用
服务端 PAT —— 任务书明确「读不构成写越权」,且附件下载无法用用户 JWT 直接
在前端拿到(保持原架构)。

### 2.3 收敛导出面

`appendCanvasReference` 改为**非导出内部函数**,只由 `saveDrawing` 在
`requireWriter` 之后调用,入参带上已校验的 token。

### 2.4 附件上传可带用户身份

`src/lib/memos/client.ts` 的 `uploadAttachment` 增加可选 `CallAuth` 参数
(不传时仍回退 PAT,兼容既有调用)。实测普通用户 JWT 可以完整走分块上传协议,
因此插图/画板的上传也不再借管理员身份。

---

## 3. 实测前提(`scripts/probe-phase36.py`)

| # | 断言 | 结果 |
|---|---|---|
| 1 | 普通用户 JWT `POST /api/attachments:upload` | ✅ 200,返回 attachment |
| 2 | 普通用户 JWT 建 / 改自己的 memo(attachments) | ✅ 200 / 200 |
| 3 | ADMIN JWT PATCH 他人 memo | ✅ 200 |
| 4 | 普通用户 JWT PATCH 他人 memo | ❌ 403 `code 7 permission denied` |

结论:用 session JWT 上传与写入可行;ADMIN 用 JWT 也能跨用户写,所以
「ADMIN 对任意笔记成功」可以只用当前用户身份完成,不需要回退 PAT。

---

## 4. 验证(`scripts/verify-phase36.py`,23/23 PASS)

验证方式:真实登录拿到 HttpOnly `ll_session` → 以**真实 HTTP 请求**调用
Server Action(`Next-Action` 头 + Flight JSON body,动作 id 取自 dev 的
`server-reference-manifest.json`)→ 再用管理员 PAT **只做核对与清理**,
确认被拒时 Memos 侧数据确实没变。

> Server Action 成功 = HTTP 200;拒绝 = HTTP 500 + Flight 错误体
> (`"message":"AUTH_REQUIRED:…"` / `"FORBIDDEN:…"`)。这是 Next 的 Server
> Action 错误信封,不是页面状态码。

### 4.1 任务书四条(核心)

| # | 断言 | 结果 |
|---|---|---|
| ① | 普通用户 A 对 B 的笔记 `uploadNoteImage` | **拒绝**,`FORBIDDEN`,B 附件 0→0、正文不变 |
| ① | 普通用户 A 对 B 的笔记 `saveDrawing` | **拒绝**,`FORBIDDEN`,B 附件仍 0、正文不变 |
| ② | A 对自己的笔记 `uploadNoteImage` | 成功 200,附件 0→1 |
| ② | A 对自己的笔记 `saveDrawing` | 成功 200,附件 1→2,正文追加 `![画板](…)` 且保留原内容 |
| ③ | ADMIN 对 B 的笔记 `uploadNoteImage` | 成功 200,B 附件 0→1 |
| ③ | ADMIN 对 A 的笔记 `saveDrawing` | 成功 200 |
| ④ | 游客 `uploadNoteImage` / `saveDrawing` / `loadDrawing` | **全部拒绝**,`AUTH_REQUIRED`,A 附件数未变 |

### 4.2 额外(伪造 session 与读路径)

| # | 断言 | 结果 |
|---|---|---|
| ⑤ | 用 A 的真实 token + cookie 里把 `user.role` 改成 `ADMIN`,写 B 的笔记 | **拒绝**,`FORBIDDEN`,B 附件未变 |
| ⑤ | 同一伪造 cookie 写 A 自己的笔记 | 成功 —— 身份取自 JWT 而非 cookie |
| ⑥ | A `loadDrawing` 自己的笔记 | 成功 200 |
| ⑥ | 游客 `loadDrawing` | **拒绝**,`AUTH_REQUIRED` |

### 4.3 清理

脚本 `finally`:删除 2 条测试笔记 + 3 个测试账号(A / B / 临时 ADMIN)。
随后 `GET /api/users` 已无 `p36*` 账号。PAT / 密码 / session token 均未打印。

---

## 5. 安全边界与已知限制

1. **cookie 只用于「有没有 session」**:`ll_session` 未签名,`role` 与 `username`
   一律以 `getMe` 的结果为准。伪造 ADMIN cookie 的实证见 4.2 ⑤。
2. **写路径不再触碰 PAT**:插图、画板保存、画板删除、正文追加全部用用户 JWT。
   PAT 仅保留在「画板附件下载」这一个只读点。
3. **生产环境的错误文案会被 Next 脱敏**:Server Action 抛错在生产构建里对
   客户端只保留 digest/通用文案;安全效果不变(拒绝发生在服务端),只是
   UI 上的具体文案在 prod 可能退化为通用错误。dev 下完整可见。
4. `deleteDrawing` 目前没有被客户端引用(不在 action manifest 里),仍按写动作
   加固,防止以后导出后重新暴露。
5. `requireWriter` 在两个文件里重复了一份(约 30 行)。这是当前文件所有权
   约束下的取舍:新增共享模块超出本阶段可改范围;两处逻辑已保持一致。

---

## 6. 改动文件

**修改(仅任务书允许的三个)**

- `src/components/note/upload-image.ts` —— `requireWriter` + 用户 JWT 读写
- `src/lib/canvas/actions.ts` —— `requireWriter`、`loadDrawing` 会话校验、
  `appendCanvasReference` 收为内部函数、全部写操作带 token
- `src/lib/memos/client.ts` —— `uploadAttachment` 可选 `CallAuth`

**新增**

- `scripts/probe-phase36.py` —— JWT 上传 / ADMIN JWT 跨用户写 / 普通用户 403 前提实测
- `scripts/verify-phase36.py` —— 23 条真实 HTTP Server Action 验证
- `docs/phase36/FINDINGS.md`、`docs/phase36/verify-output.txt`

**未触碰**:`editor.tsx`、`note` 页、`render-extra`、`shelf`、`timeline`、`CLAUDE.md`。
