# Phase 10b：附件破图修复记录

## 根因

`upload-image.ts` 与画板写入的 Markdown 图片地址都是同源 `/file/attachments/<id>`。浏览器因此请求 Next 的 `localhost:3000/file/attachments/...`，此前没有对应 Route Handler，返回 404，正文图片只能显示 alt。直接改用 Memos 地址也不行：Memos 附件下载需要 PAT，浏览器不能也不应持有 PAT。

## 实现

- 新增 `src/app/file/attachments/[uid]/route.ts`：Next 16 动态 GET 路由，服务端请求 Memos，并把成功的 `ReadableStream` 直接作为响应体返回，不缓冲完整附件。
- `src/lib/memos/client.ts` 新增 `downloadAttachment(id)`：沿用服务端 `MEMOS_BASE_URL` / `MEMOS_PAT` 配置，附件 ID 经 `encodeURIComponent` 编码；浏览器请求无需、也没有 PAT。
- 成功响应透传 `Content-Type` 和可选的 `Content-Disposition`，添加 `Cache-Control: private, max-age=3600`、`X-Content-Type-Options: nosniff` 和 `Content-Security-Policy: sandbox; default-src 'none'`。CSP 只作用于附件响应，不影响原页面 CSP；沙箱避免非图片附件在同源直接导航时执行脚本。
- 无效 ID 与 Memos 404 均返回本地 404 文本，其他上游错误返回 502；不转发上游错误 body，也不将 Authorization 写入响应。
- 初次验证发现：Memos 404 响应有 `Content-Length`，Next 路由中主动 `cancel()` 上游错误流会使代理请求悬挂。已移除该取消操作，只丢弃错误 body，实测 404 正常完成。

## 画板引用核对

`appendCanvasReference` 已用 `attachmentId(target.name)` 取 `attachments/<id>` 的末段，写入 `![画板](/file/attachments/<id>)`。真实保存后，正文中的 ID 与 Memos 附件 ID 完全一致，所以未修改 `src/lib/canvas/actions.ts`，也未改变 visibility=SPACE 联动或 `updateMask=attachments` 的整体替换契约。

## 实测

环境：`feature/p10b`、Next dev `localhost:3008`、真实 Memos `localhost:8081`、无头 Chrome CDP。测试在服务端读取主环境配置，不输出 PAT。两条专用测试笔记在断言结束后均已删除。

| 验证项 | 结果 |
|---|---|
| 上传真实 PNG，经无 PAT 的浏览器同源 URL 下载 | 200，70 字节与上传 PNG 完全一致 |
| Content-Type | `image/png` |
| Content-Disposition | 本次 Memos 未发送，代理不虚构该头；若上游提供会透传 |
| 安全响应头 | 私有缓存、nosniff、附件沙箱 CSP 已设置 |
| 不存在的附件 | 404，响应及时结束 |
| 普通插图详情页 | `naturalWidth=1`、`naturalHeight=1`，非破图 |
| 画板真实鼠标绘制并保存 | 正文 ID 与画板附件 ID 一致 |
| 画板详情页 | `naturalWidth=912`、`naturalHeight=291`，笔迹可见 |

最终完整回归：**8/8 assertions passed**。已人工查看两张截图，图像均正常渲染。

- `docs/phase10b/shots/normal-attachment.png`：普通插图详情页
- `docs/phase10b/shots/canvas-attachment.png`：画板保存后详情页

## 构建与安全检查

- `pnpm build`：通过，清单包含动态 `ƒ /file/attachments/[uid]`。
- `pnpm lint`：0 error；3 条既有 warning，分别位于 `scripts/verify-pager.mjs:3`、`scripts/verify-phase8.mjs:16`、`scripts/verify-phase8.mjs:45`，与本次修改无关。
- 扫描 `.next/static`（44 个文件）及 `src`（231 个路径）：实际 PAT 值和 `memos_pat` 前缀均 0 命中。PAT 仅在服务端读取，不进入浏览器代码或附件响应。
- 本工作树没有 `.env.local`，仓库现有扫描脚本硬编码读取该路径；临时扫描脚本改为从主环境配置加载，未打印凭据，也未加入提交。

STATUS: DONE
