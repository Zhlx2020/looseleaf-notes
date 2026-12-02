# Phase 33 新建分册双重提交修复 —— FINDINGS

> 分支:`feature/p33` · dev:`http://localhost:3038`
> 状态:**DONE**(build / lint 通过;未合并)
> 验收脚本:`scripts/verify-phase33.mjs`(CDP 真实输入,9 项断言全绿)

---

## 1. 问题与根因

用户实测:新建分册输入「go开发」按 Enter,出现**两个**同名分册。

根因(`shelf-sidebar.tsx` 的创建表单):

- 输入框同时挂了 `onBlur={() => void createBook()}` 和 `form onSubmit`(Enter)。
- 按 Enter 后 `createBook()` 发起请求并 `setBusy(true)` → 输入框变成 `disabled`,
  浏览器让焦点控件失焦 → **blur 触发第二次 `createBook()`**;
  请求成功后表单卸载,还可能再补一次 blur。
- 两次请求都通过,服务端各建一个 space → 双份。

## 2. 改动(唯一改动的源文件)

`src/components/shelf/shelf-sidebar.tsx`:

1. **in-flight 守卫**:新增 `createInFlightRef`。`createBook()` 在**发请求之前**同步置位,
   函数入口先检查;Enter / disabled 引发的 blur / 卸载引发的 blur 只有第一条能通过。
2. **成功后不复位守卫**:只在失败时(`catch`)复位,允许用户重试。
   若在 `finally` 复位,卸载 blur 会趁虚而入 —— 这正是修复的关键时序。
   守卫统一在「重新打开新建表单」时复位(点「＋ 新分册」)。
3. **成功后立即清空并关闭表单**(先 `setNewTitle("")` / `setCreating(false)`,再 `router.refresh()`),
   使后续 blur 面对的是已置位的守卫。
4. **blur 提交保留**:点别处仍是提交路径,体验不变;仅靠守卫去重。

## 3. 验收结果

`BASE=http://localhost:3038 node scripts/verify-phase33.mjs`

脚本用真实 CDP 键盘/鼠标:`Input.insertText` 输入中文,`Input.dispatchKeyEvent` 按 Enter,
`Input.dispatchMouseEvent` 点击右侧空白触发 blur;同时监听 Network 域的
`POST /api/spaces` 次数,并经 BFF `GET /api/spaces` 数同名分册。

**修复后(全部通过):**

```
PASS Enter 路径:输入框收到真实输入            p33测试
PASS Enter 路径:同名分册恰好 1 个             count=1
PASS Enter 路径:POST /api/spaces 恰好 1 次    posts=1
PASS blur 路径:输入框收到真实输入             p33点击
PASS blur 路径:同名分册恰好 1 个              count=1
PASS blur 路径:POST /api/spaces 恰好 1 次     posts=1
PASS 无 console error(忽略既有 dev 冷预渲染警告)
PASS 无 hydration 警告
PASS 清理:测试分册已删除                      []
```

**修复前对照(同一脚本、同一操作,先备份修复文件再还原旧代码执行):**

```
FAIL Enter 路径:同名分册恰好 1 个             count=2
FAIL Enter 路径:POST /api/spaces 恰好 1 次    posts=2
PASS blur 路径:同名分册恰好 1 个              count=1
```

→ 证明脚本确实能捕获这个回归,且修复把 Enter 路径的 2 次请求收敛为 1 次。
对照结果存于 `docs/phase33/shots/report-before-fix.json`,修复后结果存于 `report.json`。

### 截图 `docs/phase33/shots/`

| 文件 | 内容 |
|---|---|
| `1-enter-single.png` | Enter 创建「p33测试」后,侧栏只有一张同名纸签 |
| `2-blur-single.png` | blur 创建「p33点击」后,侧栏各只有一张同名纸签 |

### 清理

测试分册按本轮新建的 space id 逐个删除(脚本只处理 `p33测试` / `p33点击`
两个测试专用标题,不触碰其他会话/既有数据);最后一次断言确认库内无残留。

## 4. 已知限制

- 用户按 Esc 取消后立刻重开表单再次提交,会被视作新一轮创建(守卫在重开时复位);
  单次创建动作不会重复提交,符合本阶段目标。
- `router.refresh()` 期间侧栏数据更新由服务端重渲染完成,与既有行为一致。

## 5. 构建、lint 与范围

- `pnpm build`:通过。
- `pnpm lint`:0 error(仅仓库既有 scripts 的 unused-vars warning)。
- 源文件只改了 `src/components/shelf/shelf-sidebar.tsx`;新增的验收脚本、
  截图与本文档均为本阶段交付物。
- `.env.local` 从主 worktree 复用,gitignore,不提交。

STATUS: DONE
