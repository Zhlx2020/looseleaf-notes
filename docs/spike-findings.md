# Phase 0 探测结果 —— Memos 26.11.3

> 探测脚本:`scripts/spike.py`(全 Python,避免 shell 的 UTF-8 破坏)
> 原始输出:`scripts/spike-raw.txt`
> 环境:Memos 26.11.3 原生二进制(Windows amd64),SQLite,监听 `http://localhost:8081`
> 探测日期:2026-11-30

**所有结论均来自真实响应,不是 proto 推测。** 与 proto 不一致的地方见 §4。

---

## 1. 环境与凭据

| 项 | 值 |
|---|---|
| Memos 版本 | `26.11.3`(commit `09a87455`) |
| 运行方式 | 原生二进制 `memos.exe --port 8081 --data ./data` |
| 默认端口 | **8081**(不是 8080),8080 被本机其他进程占用 |
| 数据目录 | `C:\Users\zlx\Documents\AIwork\qoder\.memos-local\data` |
| 镜像 | `usememos/memos` **在本机 Docker 镜像白名单里不可用**(daocloud/1ms 两个镜像源均拒绝),故改用官方 release 二进制 |
| 首个用户 | `users/qoder`,role `ADMIN`(首个注册用户自动是 admin) |
| 空间 | `spaces/f008a07c-c792-4320-86e1-f6b31c40aaa7`,标题「手绘笔记」 |

### 创建首个用户

`needsSetup: true` 时没有专用 setup 端点,直接调 `POST /api/users` 即可(第一个用户自动成为 host/admin):

```bash
curl -X POST http://localhost:8081/api/users \
  -H 'Content-Type: application/json' \
  -d '{"username":"qoder","password":"...","displayName":"Qoder Dev"}'
```

> **注意 body 是扁平的 User,不是 `{"user":{...}}`** —— 见 §4.1。

### 换取 PAT

```bash
# 1) 登录拿短期 JWT(有效期 15 分钟)
JWT=$(curl -s -X POST http://localhost:8081/api/auth/signin \
  -H 'Content-Type: application/json' \
  -d '{"passwordCredentials":{"username":"qoder","password":"..."}}' | jq -r .accessToken)

# 2) 换长期 PAT(token 值只此一次返回)
curl -s -X POST http://localhost:8081/api/users/qoder/personalAccessTokens \
  -H "Authorization: Bearer $JWT" -H 'Content-Type: application/json' \
  -d '{"description":"papyr-app-dev","expiresInDays":0}'
```

实测返回:`{"personalAccessToken":{"name":"users/qoder/personalAccessTokens/<uuid>",...},"token":"memos_pat_..."}`
`expiresInDays: 0` = 永不过期。

---

## 2. 关键结论

### 2.1 中文与 emoji 完全无损

```
sent: '中文内容测试 —— 手绘笔记 ✅ こんにちは'
got : '中文内容测试 —— 手绘笔记 ✅ こんにちは'
content == sent ? True
```

→ **不用担心中文存储问题。** Memos 存的是原始 UTF-8 字节。

### 2.2 元数据编码:三种方案往返全部无损

| 方案 | 内容 | 往返 | Memos 生成的 snippet |
|---|---|---|---|
| A frontmatter | `---\nll: {...}\n---\n正文` | ✅ IDENTICAL | `ll: {...} 正文`(**污染**) |
| B HTML 注释 | `<!--ll:{...}-->\n正文` | ✅ IDENTICAL | `正文`(**干净**) |
| C 首行标记 | `[ll] {...}\n正文` | ✅ IDENTICAL | `[ll] {...} 正文`(**污染**) |

**判定**:存储层三者都能无损往返,所以决定权在**前端**——哪种最容易被剥离且最不可能漏进渲染。

**采用方案 B(HTML 注释)**:
- Markdown 渲染器按标准把 HTML 注释当注释节点,天然不可见
- snippet 干净(方案 A/C 会把元数据混进摘要)
- 剥离逻辑最简单:正则 `^<!--ll:(.*?)-->\n?` 匹配前缀
- 风险:若正文中间出现 `<!--ll:` 会被误匹配 → 解析时**只认第一个字符位置**的行首匹配

### 2.3 `property.title` 永远是空

Memos **不会自动提取标题**(`property.title = ''`)。我们的前端必须自己从 content 推导标题(取首个 `# 标题` 或首个非空行)。

### 2.4 CEL filter 语法要点

| filter | 结果 |
|---|---|
| `parent == null` | ✅ 200 |
| `visibility == 'PRIVATE'` | ✅ 200 |
| `creator == 'users/qoder'` | ✅ 200 |
| `space == 'spaces/<uuid>'` | ✅ 200,count 正确 |
| `tags != ''` | ❌ 400 —— `tags` 是 list,`!=` 无重载 |

tags 要用 `"work" in tags` 这种成员判断,不能用 `!=` / `==`。

### 2.5 附件上传是分块协议,不是 multipart

`POST /api/attachments:upload`,JSON body(`body: "*"`),int64 字段**序列化为字符串**:

```json
{
  "spec": {
    "attachment": { "filename": "ll-probe.txt", "type": "text/plain" },
    "totalSize": "20"
  },
  "writeOffset": "0",
  "data": "<base64 文件字节>",
  "finishWrite": true
}
```

响应:`{"uploadId":"...","committedSize":"20","maxChunkSize":2097152,"attachment":{...}}`

要点:
- `maxChunkSize` = **2 MB**,大于此必须分块多次上传
- `attachment` 里字段名是 **`type`**(不是 contentType),`size` 是 OUTPUT_ONLY
- 一次调用即可完成(spec + data + finishWrite 同发)
- 上传返回的 attachment 需要再 PATCH 到 memo 上才会关联

**下载路径**:`GET /file/attachments/<id>` 或 `/file/attachments/<id>/<filename>` 均返回 200。

### 2.6 关联附件到 memo

```
PATCH /api/memos/<id>?updateMask=attachments
body: { "name": "memos/<id>", "attachments": [ <attachment 对象> ] }
```
✅ 200,响应中 attachment 带上了 `"memo": "memos/<id>"`。

---

## 3. 已验证可用的端点清单

| 方法 | 路径 | 状态 |
|---|---|---|
| GET | `/api/instance/profile` | ✅ |
| GET | `/api/auth/me` | ✅ PAT 可用 |
| POST | `/api/users` | ✅ 扁平 body |
| POST | `/api/auth/signin` | ✅ |
| POST | `/api/users/{u}/personalAccessTokens` | ✅ |
| GET/POST | `/api/spaces` | ✅ |
| GET | `/api/memos?filter=&pageSize=&pageToken=` | ✅ |
| POST | `/api/memos` | ✅ 扁平 body |
| GET/PATCH/DELETE | `/api/memos/{id}` | ✅ PATCH 必带 updateMask |
| POST | `/api/attachments:upload` | ✅ 分块协议 |
| PATCH | `/api/memos/{id}?updateMask=attachments` | ✅ |

错误形状:`{"code":<int>,"message":"<可读信息>","details":[]}`;未认证是 `code:16, message:"authentication required"`。

---

## 4. 与 proto 推测不一致的地方(踩坑记录)

### 4.1 body 是扁平的,不是嵌套的

proto 里 `CreateMemoRequest { Memo memo = 1 }` 让人以为要传 `{"memo":{...}}`。**错。**
HTTP 注解是 `body: "memo"`,意思是**整个请求体就是 Memo 本身**:

```json
✅ { "content": "正文", "visibility": "PRIVATE" }
❌ { "memo": { "content": "正文" } }   → content 被忽略,存成空字符串
```

`POST /api/users` 同理:`{"username":"...","password":"..."}` 而非 `{"user":{...}}`。

### 4.2 `updateMask` 是 query 参数,不是 body 字段

```
❌ PATCH /api/memos/<id>  body {"memo":{...},"updateMask":"content"}
   → 400 could not find field "updateMask" in "memos.api.Memo"

❌ PATCH /api/memos/<id>  body {"name":..., "content":...}   (不带 mask)
   → 400 invalid update path: name

✅ PATCH /api/memos/<id>?updateMask=content   body {"name":"memos/<id>","content":"..."}
```

### 4.3 路径不带 `/v1`

实际是 `/api/memos`,**不是** `/api/v1/memos`。proto 里也没有 v1 段。

### 4.4 `tags` / `property` 是只读

`Memo.tags` 和 `Memo.property` 都是 OUTPUT_ONLY,不能写入。`tags` 由 Memos 从正文 `#标签` 派生,`property` 是它自己算的摘要属性(是否含链接/代码/任务列表)。

### 4.5 附件不是 multipart

见 §2.5。

---

## 5. 尚未验证(留待 Phase 3/4)

- `relations`(双链)、`reactions`(表情)、`memo shares`(公开分享链接)的实际请求形状
- `@usememos/canvas` 在 Next 16 客户端组件里的渲染与 `readScenePng` 往返
- Looseleaf 的 `dangerouslySetInnerHTML` 注入 SVG 在 SSR 下是否产生 hydration 警告(**Phase 1 优先验这个**)
- `globals.css` 里 shadcn 合并 Looseleaf token 时出现的自引用变量(如 `--ll-code-punct: var(--ll-code-punct)`)是否会失效 —— 需在 Phase 1 检查颜色是否正常

---

## 6. 下一步

Phase 1:骨架与 BFF。实现要点按本文修正:

- `src/lib/memos/client.ts` —— 所有请求走扁平 body + query updateMask
- `src/lib/memos/meta.ts` —— HTML 注释方案的编解码
- `src/app/api/memos/*` —— BFF,服务端持 PAT
