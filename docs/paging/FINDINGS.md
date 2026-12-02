# Phase 8 分页 —— 实测结论与交付

> 分支:`feature/paging`(隔离 worktree `app-paging`)
> 探针:`scripts/probe-paging.py` 及 `scripts/verify-paging-*.py`
> 全部结论来自真实 Memos 26.11.3 响应,非 proto 推测。

---

## 1. Memos 分页契约(实测)

### 1.1 响应只有 `memos` + `nextPageToken`,没有 total

```
GET /api/memos?filter=parent == null&pageSize=3
→ { "memos": [...3条], "nextPageToken": "CAMQAw==" }
```

- **没有 `total` 字段**,拿不到总数。
- `nextPageToken == ""` 表示没有下一页。

### 1.2 `pageToken` 是 protobuf `{limit, offset}` 的 base64

实测解码 `CAMQAw==` → `08 03 10 03`:

| 字节 | 含义 |
|---|---|
| `08 03` | field 1 (varint) = 3,即 limit=3 |
| `10 03` | field 2 (varint) = 3,即 offset=3 |

**关键发现:Memos 服务端信任 token 里的 `offset`,可自造 token 翻到任意页:**

```
pageToken = base64( varint(limit) 用 field 1 + varint(offset) 用 field 2 )
```

实测:自造 `CBQQFA==`(limit=20, offset=20)直接翻到第 2 页,与顺序 `orderBy` 结果**逐条一致**。

### 1.3 `offset` 查询参数被忽略

`GET /api/memos?pageSize=3&offset=3` 仍然返回前 3 条(offset 被忽略)。
所以翻到任意页**只能靠自造 pageToken**,不能靠 `offset` 参数。

### 1.4 `pageToken` 的 `limit` 优先于 `pageSize` 参数

| 请求 | 返回条数 |
|---|---|
| token limit=21 + query pageSize=20 | **21**(token 里的 limit 生效) |
| token limit=20 + query pageSize=21 | **20** |
| token limit=21 + query pageSize=21 | **21** |

→ 这是「多拉一条探下一页」方案的基础:`pageSize=20` 但 token 里 limit=21,拿到 21 条即说明有下一页。

### 1.5 `nextPageToken` 与 CEL / state / orderBy 无关

`orderBy: "pinned desc, create_time desc"` + 自造 token 翻页,结果与全量顺序**逐条一致**。
`state=ARCHIVED` + 自造 token 同样成立。搜索态(`content.contains`)、`space == null`(散页)、`"tag" in tags`、多词 AND 组合下,`nextPageToken` 行为一致,均能翻页。

### 1.6 边界:恰好整除时最后一页 token 为空

total=26,`pageSize=13` 整除 → 第 2 页(offset=13)返回 13 条且 `nextPageToken=""`。
`pageSize=26` 恰好一页 → `nextPageToken=""`。

---

## 2. 总数方案取舍

| 方案 | 取舍 | 结论 |
|---|---|---|
| 首拉 `pageSize=1` 探总数 | 无法拿到 total,只能拿到一条 | ❌ 不可行 |
| 依赖响应 total 字段 | Memos 无此字段 | ❌ 不可行 |
| **本页多拉 1 条探「有无下一页」** | 每次翻页多一次请求(并发),不追求精确总数 | ✅ 采用 |

**采用方案**:每页发两个并发请求 —— 本页 `pageSize=20`,以及 `limit=21` 的探针请求。
`probe.length > 20` 即 `hasNext=true`,决定「下一页」按钮可点性。**不显示总页数**,分页条只显示「第 N 页」+ 上一页/下一页,无更多数据时下一页置灰。

> 为什么不显示「总页数」:Memos 无 total,拿总页数需要额外拉全量或反复探测,违背「服务端分页、不拉全量」的初衷。任务书允许「当前页/总页数**或**『第 N 页』」,故选「第 N 页」。

---

## 3. 实现

| 文件 | 改动 |
|---|---|
| `src/lib/memos/workspace.ts` | `loadWorkspaceNotes` 增加 `page` 入参,返回 `{ notes, page, hasNext, error }`;新增 `encodePageToken`(自造 protobuf token);每页 `WORKSPACE_PAGE_SIZE = 20` |
| `src/app/api/memos/route.ts` | BFF 透传 `?page=`;页码模式自造 token + 多拉一条探 `hasNext`;保留旧 `pageToken` 透传契约 |
| `src/app/page.tsx` | 读取 `?page=`,非法值回退第 1 页,传给 `WorkspaceContent` |
| `src/components/timeline-list.tsx` | 接收 `page`/`hasNext`;新建入口卡只在第 1 页显示;渲染分页条 |
| `src/components/shelf/list-pagination.tsx` | 新建分页条组件(白名单 `Icon` 手绘箭头 + 正文层数字) |

**服务端分页**:URL `?page=N` 与现有 `view/q/tag` 参数组合生效,统一走 Memos 服务端。
「全部」「散页」「归档」「分册」「搜索」各视图共用 `loadWorkspaceNotes`,全部走分页。

---

## 4. 截图清单(`docs/paging/shots/`)

| 文件 | 内容 |
|---|---|
| `1-page1.png` | 首页第 1 页(含新建入口卡) |
| `2-page2.png` | **第 2 页内容**(证明真分页,非前端切片) |
| `3-search.png` | 搜索态第 1 页(命中高亮) |
| `4-book.png` | 分册视图第 1 页 |
| `5-book-page2.png` | 分册视图第 2 页:**分页条样式 + 下一页置灰** |
| `6-search-page2.png` | **搜索 + 分页组合**:第 2 页,高亮与分页条同框 |

> 为演示「搜索/分册」分页,临时造了「分页演示」分册(22 条),截图后已用
> `scripts/cleanup-paging-demo.py` 全部清理,未污染真实数据。

---

## 5. 自验结果

- `pnpm lint` ✅ 通过
- `pnpm build` ✅ 通过
- `GET /api/memos?page=2` 返回第 2 页 6 条(原 26 条数据下),第 3 页为空 ✅
- 分册第 2 页:上一页可点、下一页置灰 ✅
- 搜索态 `?q=笔记&page=2` 命中高亮 + 分页条同框 ✅
- 越界页(第 3 页)返回空列表,落在 `TimelineEmpty` ✅

---

STATUS: DONE
