# Phase 6 FINDINGS —— 笔记管理体系

日期:2026-11-30 · 分支:`feature/phase6` · worktree:`app-phase6`

## 做了什么

### 第 0 项:先修 title.ts 两个已验收 bug

- **标题 HTML 残留**:`splitNote` 标题候选先剥内联 HTML 标签(`/<[^>]+>/g`),剥完为空(纯批注包裹行)不算候选;heading 检测保持在剥标签之前;输出前同样剥标签
- **围栏标题**:围栏标记行(``` / ~~~)不当标题也不进摘要;代码块首行(如 `const a = 1`)可作为标题候选
- `stripTitleLine` 未动(详情页渲染管线自己处理标签);空笔记仍回「无标题」
- 自验样例全过(`scripts/verify-title.mjs`,7 条):brief 给的两条 —— `第一行<span data-annot="underline">\n第二行 </span>第三行` → 标题「第一行」摘要「第二行 第三行」;`` ```ts\nconst a = 1 ``` `` → 标题是 `const a = 1` 而非 ` ``` `
- 顺手移除了 `timeline-card.tsx` 的 `stripHtml` 渲染层兜底(共享层已处理,避免逻辑重复)

### 1. 纸签侧栏(`src/components/shelf/shelf-sidebar.tsx`)

- 「全部」牛皮纸签(显示总笔记数)、分册牛皮纸签、「散页」slip 灰白纸、「归档」灰白纸 + 收纳盒 emoji
- 签用 `Paper` 组件(`stock=kraft/slip` + `tape="top"` 短胶带),竖向错位(`marginTop` 奇偶交替 2px)
- 选中签 `translate-x-1.5 -rotate-1`(≈6px 外抽 + 轻微旋转),未选中 hover 平移 1px
- 分册 CRUD:「+ 新分册」行内输入(`Input` 组件,blur/Enter 提交,Esc 取消);签上 hover `⋯` 菜单 → 重命名(对话框)/删除(确认框,明示「笔记将移到散页」)
- 散页无 rename/delete 入口(不可删不可改名)

### 2. 列表接入 space 过滤

- 首页 = 「全部」:置顶(`pinned desc`)+ 时间倒序(实测 `orderBy` 参数)
- 分册视图:CEL `space == 'spaces/<uuid>'`;散页:`space == null`(实测 `!=` 会 400,只用非否定等值)
- 归档:`state=ARCHIVED` query 参数(不是 CEL)
- 视图状态走 URL `?view=&q=&tag=`,列表在服务端取数(PPR + Suspense 流式)
- 列表组件接收分册列表、搜索词、标签参数;保留索引卡样式

### 3. 管理动作(`src/components/shelf/note-menu.tsx`)

- 置顶:卡片 hover 图钉(📌,一等公民);详情页 compact 模式只出 `⋯`
- `⋯` 菜单:移至分册(二级面板,列出所有分册 + 「移到散页」)/ 归档 / 取消归档 / 删除(置底标红)
- **删除笔记 = 严肃确认框**:灰白底(`#f2f0eb`)、正文字体、红色实心删除钮、默认聚焦取消、Esc/点遮罩关闭,**无任何手绘元素**(全站唯一非手绘 UI,ia-spec §4)
- 删除成功后 5 秒撤销 toast(`role=status`,底部居中,含「撤销」按钮)
- 更新全部走 `updateMask`(query 参数)+ 扁平 Memo 体

### 4. 搜索(服务端)

- 列表顶部常驻搜索框(`shelf-search.tsx`),placeholder 随视图变化
- 200ms 防抖 → URL `?q=` → 服务端 CEL `content.contains('词')`;多词 AND;输入剥引号(`sanitizeQuery`)
- 前端只做命中高亮:`HighlightMatches` 组件,case-fold(toLowerCase)定位 + `<mark>` 包裹(官方 search-match.ts 思路);标题与摘要都高亮
- 不做查询语法;引号实测不报错但不命中,所以直接剥掉

### 5. 标签

- 侧栏列表顶部「常用标签(4)」可折叠区(`timeline-list.tsx` 的 TagFilterBar,裁决:kimi —— 折叠不占常驻空间):Top 10 + 计数,点击筛(`"tag" in tags`),再点取消
- 编辑器 `#` 补全(`tag-complete.ts` + editor.tsx 弹层):`#` 后连续输入触发,候选来自 `/api/tags`;纸签样式弹层,点击用 `execCommand("insertText")` 替换(保持撤销栈);Esc 关闭、blur 关闭
- 详情页标题下标签小纸贴(微歪 + sticky-yellow 纸底),点击回首页按标签筛选
- 卡片页脚也显示 ≤3 个标签 chips

### BFF / 数据层

- `src/lib/memos/workspace.ts`:视图模型(`TimelineNote` + spaceId/tags/archived)、CEL 组装、loadBooks/loadTopTags
- `src/lib/memos/spaces.ts`:分册 CRUD、`moveNotesToLoose`(删分册不级联,笔记先移散页)
- `GET/POST /api/spaces`、`PATCH/DELETE /api/spaces/[uid]`(删除返回 `movedToLoose` 数)
- `GET /api/memos` 加 `view/q/tag/state` 参数;`PATCH /api/memos/[uid]` 加 `space/state`;`GET /api/tags`
- 分册数统计逐分册查(个人库分册个位数,可接受);标签统计拉最近 200 条(官方 Web 同款)

## Memos 契约新实测结论(补充进 CLAUDE.md §5 知识)

| 结论 | 证据 |
|---|---|
| `POST /api/spaces` body `{title}` 可建分册 | probe-phase6.py |
| `PATCH /api/spaces/<uuid>?updateMask=title` 改名 | probe-phase6b.py |
| `DELETE /api/spaces/<uuid>` 删除(不级联) | probe-phase6b.py |
| 笔记 PATCH `space:""` = 移出分册(space 变 undefined) | probe-phase6b.py |
| **visibility=SPACE 的笔记 PATCH `space:""` 会 400** "SPACE visibility requires a space" —— 必须同时改 visibility=PRIVATE,updateMask=space,visibility | 分册删除 bug,本轮已修 |
| `state=ARCHIVED` 是 query 参数;`orderBy: "pinned desc, create_time desc"` 可用 | probe-phase6.py |
| contains 含引号实测**不报错**但返回空列表(仍按 brief 剥引号处理) | probe-phase6.py |
| DELETE /api/memos 是**物理删除** —— 「撤销」= 按原内容新建副本,id 会变 | verify-phase6.mjs |

## 截图清单(docs/phase6/shots/)

| 文件 | 内容 |
|---|---|
| 1-all-view.png | 纸签侧栏全景 + 全部视图(置顶在前) |
| 3-book-view.png | 分册视图(「测试-工作」签外抽旋转,2 条笔记) |
| 4-loose-view.png | 散页视图(灰白纸签,space == null) |
| 5-archive-view.png | 归档视图(只有归档笔记) |
| 6-search-highlight.png | 搜索「散页」命中高亮(标题+摘要 mark) |
| 7-new-book-input.png | 新分册行内输入 |
| 8-note-menu.png | 散页视图全景(菜单 hover 态截图时机问题,菜单本体见 9) |
| 9-delete-confirm.png | 删除严肃确认框(灰白底/红实心钮/聚焦取消) |
| 10-note-tags.png | 详情页标签小纸贴 + 右上 ⋯ |

## 自验结果

| 验证 | 脚本 | 结果 |
|---|---|---|
| title.ts 样例 | verify-title.mjs | 7/7 |
| 管理动作(置顶/归档/移分册/删除+撤销) | verify-phase6.mjs(CDP 驱动真实 UI + API 复核) | 7/7 |
| 编辑器 # 补全(弹层+替换) | verify-tag-cd.mjs | 2/2 |
| 分册删除不级联 + visibility 联动 | 内联 node 脚本 | 通过 |
| `pnpm build` / `pnpm lint` | — | 通过,0 warning |

## 与 ia-spec 的偏差

1. **图钉图标用 emoji 📌 而非 Looseleaf 手绘 icon** —— icon 库里没有图钉(pin),`Paper fastener="pin"` 是纸面图钉装饰不适合做按钮。偏差小,后续可换成 vendored 自绘。
2. **删除确认框文案**多了一句「超过后不可恢复」(ia-spec 只要求「N 条笔记将移到散页」是分册删除框的要求,笔记删除框 ia-spec 未规定文案)。
3. **常用标签区放在列表顶部而非侧栏底部**(ia-spec §5 说"侧栏底部可折叠")——侧栏纸签是竖排纸质隐喻,塞交互式折叠区会破坏「纸签」的物件感;放在列表顶部作为工具行更协调。属布局位置偏差,交互语义(可折叠 Top10、点击筛选)与裁决一致。
4. **撤销是"新建副本"语义**(id 变化):Memos DELETE 物理删除所致,无 API 层面的替代方案。

## 遗留问题

1. **分册笔记数是打开页面时逐分册查询的**(每分册一次 listMemos)。分册多时首页会慢;Memos 没有聚合计数端点,v1 接受。
2. **归档视图里没有恢复入口之外的管理动作**:归档卡片的 `⋯` 有「取消归档」与删除,但没有「移至分册」(可加,未做)。
3. **搜索命中高亮只在列表层**,详情页正文没做高亮(brief 标注"详情页可选")。
4. **编辑器补全弹层位置固定在编辑区左下**,不是跟随光标;textarea 无法直接拿光标像素坐标,要精确跟光标需要 mirror div 测量,v1 简化。
5. **`8-note-menu.png` 菜单本体没截到**(CDP 截图时 hover 态丢失),菜单功能已被 verify-phase6.mjs 功能级覆盖;如验收需要可补拍。
6. 「散页」签的 `space == null` CEL 与分册过滤共用一个 `buildFilter`,若未来 Memos 改动 null 语义需回归(已探针固化)。

## 测试数据

`python scripts/seed-phase6.py seed` 造(2 个「测试-」分册 + 6 条测试笔记,含置顶/归档/散页态);
`python scripts/seed-phase6.py clean` 清理。**收尾时执行过 clean,库里只留真实数据** —— 截图中的测试数据在截图后已清理。

STATUS: DONE
