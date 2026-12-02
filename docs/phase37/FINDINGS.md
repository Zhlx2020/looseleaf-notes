# Phase 37 收尾四小项 —— FINDINGS

> 分支 `feature/p37`;dev 跑在 **3042**;未合并。
> 验证脚本:`scripts/verify-phase37.mjs`(截图 + DOM 断言)、`scripts/verify-phase37-console.mjs`(dev 控制台)。
> 截图目录:`docs/phase37/shots/`。

## 总览

| # | 问题 | 状态 | 证据 |
|---|---|---|---|
| 1 | 详情页标题下的提取标签行与正文内联标签重复 | ✅ | `.ll-note-tags` 行数 0;正文 `a[data-tag]` 仍有 3 个 |
| 2 | 375 窄屏列表卡片被两栏压到 133px | ✅ | 375 视口卡片 **333px**(≥280);桌面两栏未变 |
| 3 | dev `/note/new` 出现 `Date.now() while prerendering` | ✅ | 负对照可复现;加 `connection()` 后控制台 0 条 |
| 4 | Memos code 7(permission denied)被映射成 400 | ✅ | 非属主 PATCH 实测 **403** `{"error":"permission denied","code":7}` |

---

## 1. 详情页标签去重

**改动**:`src/app/note/[uid]/page.tsx` 删除标题下的 `TagChip/TagLink` 提取行(原 Phase 18 的
`.ll-note-tags` 蓝字链接行),连同只服务于它的 `normalizeTag` / `TagLink` 两个函数。
p35 的状态贴纸、`NoteStatusSticker`、`NoteMenu` 一行未动。

**保留**:
- 正文内联 `#标签`(`rehypeHashtags` 渲染成 `.ll-note-prose a[data-tag]`,可点筛选);
- 时间线卡片页脚 chips(`timeline-card.tsx`,未改)。

**实测**(`/note/HGGAqe9hXYCnUcGEUa4cSz`,1440):
- `document.querySelectorAll('.ll-note-tags').length === 0`
- 正文内联标签:`["设计", "复盘", "p31demo"]`
- 截图:`shots/detail-tags-dedup.png`(标题下已无标签行)、`shots/detail-tags-inline.png`(正文末尾三个内联标签仍在)。

**如实记录**:左侧信息栏(Phase 31 `note-meta-rail`)仍有一行「标签 #设计 #复盘 #p31demo」。
它是元信息栏,不是被报的「标题下提取行」,且 `note-meta-rail.tsx` 不在本阶段文件所有权内,未动。

---

## 2. 375 窄屏卡片宽度

**改动**:
- `src/app/page.tsx`:两栏容器改为 `flex-col`(<640)/ `sm:flex-row`(≥640);侧栏包进 `ShelfDock`。
- `src/components/timeline-list.tsx`:新增 `ShelfDock` 客户端组件 —— 窄屏顶部一个「分册」按钮,
  点开显示纸签栏;桌面用 `sm:contents` 把包裹层「拆掉」,`nav` 仍是两栏 flex 的直接子项,
  `sticky top-14` 照常生效。折叠用 `hidden`,**children 只挂载一份**(不会出现两个
  ShelfSidebar 各自请求会话 / 各自挂一份日历)。
- 窄屏展开时把 `nav` 覆盖为 `static / w-full / max-h-none`(纸签栏的 `sticky + w-44` 是桌面形态)。

**实测**(headless Chrome,375×812):
| 指标 | 值 |
|---|---|
| 视口 | 375 |
| 卡片宽度 | **333px**(5 张全部一致) |
| 「写一张」卡宽度 | 333px |
| `nav` 实例数 | 1 |
| 折叠态 `#shelf-dock` | `display:none` |
| 展开后 | `display:block`,`nav` 宽 333、`position:static`,`aria-expanded=true` |
| 控制台 | 0 error / 0 warning |

> 333 而不是 343:页面 `px-4` 占 32px,另有约 10px 的滚动条布局宽度(截图参数 `--hide-scrollbars`
> 只隐藏视觉)。无论哪种算法都 ≥280px。

**桌面未回归**(1440):`nav` 宽 176、`position:sticky`;卡片宽 760;折叠按钮隐藏;
`#shelf-dock` 为 `display:contents`。

截图:`shots/home-375.png`(折叠态,卡片满宽)、`shots/home-375-shelf-open.png`(展开态)。

---

## 3. `getSession` 的 `Date.now()` 预渲染警告

**改动**:`src/lib/auth/session.ts` 在读取 cookie / 判定过期之前 `await connection()`
(`next/server`)。`connection()` 在预渲染期返回一个挂起的 Promise(后续代码不执行),
在请求期(Route Handler / Server Action 的 `phase === "action"`)直接 resolve ——
**过期判定逻辑本身未改**。

**负对照(先证明问题存在)**:临时注释掉 `await connection()`,冷启动 dev,
用带合法 session cookie 的浏览器访问 `/note/new`,控制台复现:

```
Error: Route "/note/new": Next.js encountered the unstable value `Date.now()` while prerendering.
    at getSession (...session.ts)
    at NewNoteGate ...
```

> 无 cookie 时 `decodeSession` 返回 null,根本走不到 `Date.now()`,所以复现必须带登录态。

**修复后**:同样冷启动 + 合法 cookie,控制台 `[]`(0 条),编辑器正常渲染(`PATH /note/new`)。

---

## 4. code 7 → 403

**改动**:`src/lib/memos/client.ts` 的 `statusFor` 增加 `if (code === 7) return 403;`
(原先落到「上游 4xx → 400」)。

**实测**:用新建的普通用户 `p37demo4485` 对 `qoder` 的 PRIVATE 笔记
`memos/i6b5M9CMpHsqRtejBiazJz` 发 `PATCH /api/memos/<uid> {"pinned":true}`:

```
HTTP/1.1 403 Forbidden
{"error":"permission denied","code":7}
```

写入被拒、memo 未被修改。读取路径不变(读走服务端 PAT,仍 200)。

---

## 5. 会话回归(登录 / 登出 / 过期)

| 场景 | 结果 |
|---|---|
| `POST /api/auth/signin`(新用户) | 200 + `ll_session` cookie |
| 带 cookie `GET /api/auth/session` | `{"user":{"username":"p37demo4485",...}}` |
| 带 cookie `GET /note/new` | 200,渲染编辑器(placeholder「从今天卡住我的一件事写起…」) |
| 不带 cookie `GET /note/new` | 流式重定向到 `/signin` |
| 篡改 `expiresAt` 为过去 | `/api/auth/session` → `{"user":null}`;`/note/new` → `/signin` |
| `POST /api/auth/signout` | 200,`Set-Cookie: ll_session=; Max-Age=0`;之后 session 为 null |

登录态截图:`shots/login-home.png`(顶栏显示「P37 演示」+ 退出按钮,无「登录」入口)。

---

## 6. 构建 / Lint

- `pnpm lint`:0 error(6 条 warning 均为 `scripts/` 里既有的未使用变量;本阶段新增的
  `scripts/verify-phase37*.mjs` 已清零)。
- `pnpm build`:通过(Next 16.4.6 / Turbopack,17 条路由静态生成完成)。

---

## 7. 备注

- 验证用的普通用户 `p37demo4485`(密码 `p37-demo-pass`)留在本地 Memos 实例中,便于复查。
- 未修改:`editor`、`render-extra`、`annotation`、`shelf-sidebar`、`note-menu`、`layout`、`CLAUDE.md`。
- `src/components/timeline-list.tsx` 新增 `ShelfDock` 是布局需要(文件所有权允许);它只是
  窄屏折叠容器,不改变列表本身的渲染。
- dev 服务仍在 **3042** 运行,未合并到 main。

**STATUS: DONE**
