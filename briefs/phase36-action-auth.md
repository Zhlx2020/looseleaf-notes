# 任务书:Phase 36 Server Action 权限漏洞修复(安全)
你是 p36。安全缺口已核实。
## 问题
`src/components/note/upload-image.ts` 与 `src/lib/canvas/actions.ts` 是 "use server" Server Action,内部用 `updateMemo/getMemo`(走 PAT 管理员身份)写任意 memoId,但**没有 session 校验**——任何登录/未登录用户都能在浏览器调用,以管理员身份改**任意人的笔记**的 attachments/content,绕过 p27 权限收敛。
## 契约(已核实)
- `client.ts` 的 getMemo/updateMemo/deleteMemo 接受 `CallAuth`(可传 `token` → Authorization: Bearer <token>)
- `src/lib/auth/session.ts`: `getSession()` 返回 {user:{username, role,...}, token?...} 需确认结构;`SESSION_COOKIE`
- 现有 403 守卫范例见 `src/app/api/memos/route.ts`、`src/app/api/spaces/[uid]/route.ts`
## 任务
1. 两个 Server Action 内**先 getSession()**:无 session → 直接抛/返回 AUTH_REQUIRED;取 session 的 JWT 作为 CallAuth.token 传 updateMemo/getMemo(以当前用户身份写,不再用管理员 PAT 写)
2. **归属校验**:getMemo(noteId) 后,仅当 memo.creator 是当前用户 或 当前 role=ADMIN 才允许;否则拒绝(403 语义)
3. 附件读取(下载画板图)若需 PAT 读,保留服务端 PAT 读**是允许的**(读不构成写越权),但写必须 session 身份 + 归属校验
4. 验证(必须实证):①普通用户 A 对他人笔记调用 upload 画画保存 → 被拒;②A 对自己笔记 → 成功;③ADMIN 对任意笔记 → 成功;④未登录调用 → 拒
## 文件所有权
只许改:src/components/note/upload-image.ts、src/lib/canvas/actions.ts、src/lib/memos/client.ts(如需)、src/lib/auth/session.ts(如需导出 token)。
不许碰:editor.tsx、note 页、render-extra、shelf、timeline、CLAUDE.md。
## 交付
分支 feature/p36;build/lint;截图/脚本 docs/phase36/(四条验证结果);FINDINGS STATUS: DONE;dev 3041;不合并
