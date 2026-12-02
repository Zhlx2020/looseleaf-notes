# Phase 21 FINDINGS —— 搜索的本地补充检索(跨批注边界)

日期:2026-12-01 · 分支:`feature/p21` · worktree:`app-p21` · dev server:**3026**(未合并)

终审会第一优先项:服务端 CEL `content.contains` 匹配的是**带批注标签的源码字符串**,
搜索词一旦跨过批注边界(如 `<span data-annot="circle">天气</span>很好`,搜「天气很好」)
就静默搜不到。用户不会认为「功能有限」,而会认为「笔记丢了」,反复换词直到放弃。

本轮在服务端搜索之外加了一层**有上限的本地补充检索**,只在服务端结果不足时执行。
`pnpm build` 通过,`pnpm lint` 0 error(仅 `scripts/` 里 5 条既有 warning)。
浏览器实测:控制台 **0 error / 0 hydration 警告**。

---

## 1. 行为

| 项 | 规则 |
|---|---|
| 触发条件 | 有搜索词、第一页、**服务端结果 < 3 条**(`SUPPLEMENT_THRESHOLD`) |
| 扫描范围 | 当前视图(全部 / 散页 / 归档 / 分册)+ 标签限定,与主搜索同一套 `buildWorkspaceFilter` |
| 拉取量 | 该范围最近 **100 条**(`SUPPLEMENT_SCAN_LIMIT`) |
| 匹配 | 剥掉 HTML 注释、标签、批注壳与常见实体后的纯文本,case-folded 子串匹配;多词按空白拆分、**全部出现**才算命中(与服务端 AND 语义一致) |
| 去重 | 只收「服务端 CEL 搜不到、纯文本能搜到」的笔记(`rawMatched === false`),因此不会与任意一页的服务端结果重复 |
| 展示 | 单独成段,列表上方标注 **「本地补充结果(跨批注边界的词也能命中)」**;卡片复用 `TimelineCard` 与 `HighlightMatches` 同款高亮 |
| 性能 | 补充请求**顺序执行**且仅在触发条件下发生;正常搜索(结果 ≥ 3)不会多付一次 100 条拉取 |

关键实现细节:

- 剥标签时**不能插入空格** —— 插入空格会把「天气」和「很好」重新隔开,跨边界仍然匹配不到;
  只有摘要截取时才折叠空白。
- 摘要片段从**去掉标题行后的正文**里取,避免卡片把标题重复显示一遍;若唯一命中就在标题里,
  标题本身已有高亮,摘要留空。
- 补充路径失败(网络 / API 错误)静默降级为空,不拖垮主搜索结果。

## 2. 实测

演示笔记(临时创建,截完已删除):

```markdown
# 今天的天气

今天<span data-annot="highlight">天气</span>很好,适合把笔记本带到公园写。

窗外<span data-annot="circle">天气</span>很好,但风有点大。
```

| 查询 | 服务端 CEL 命中 | 本地补充命中 | 结果 |
|---|---|---|---|
| `天气很好` | 2 条(其他笔记) | 1 条(演示笔记) | 2 条服务端结果 + 独立标注的补充区,命中词高亮 |
| `窗外天气` | **0 条** | 1 条 | 不显示「没有匹配的笔记」空态,直接展示补充结果 |
| `的` | 5 条(≥ 阈值) | — | 无补充区,不触发补充拉取 |
| `窗外天气` + `view=loose` | 0 条 | 1 条(演示笔记在散页) | 范围限定生效 |
| `窗外天气` + `tag=nomatch` | 0 条 | 0 条 | 标签限定生效,回到搜索空态 |

截图探针(`scripts/shot-phase21.mjs`)输出:

```json
{
  "label": "本地补充结果(跨批注边界的词也能命中)",
  "supplementCards": 1,
  "serverCards": 2,
  "hrefs": ["/note/fLFUEjGMkxw6kiJKGau4re"],
  "hasDemoNote": true,
  "marks": ["天气很好"]
}
```

- 补充区里的 `天气很好` 在服务端源码中分别被 `highlight` / `circle` 标签截断,
  本地纯文本匹配后由 `HighlightMatches` 高亮成同款记号笔下划线。
- 删除演示笔记后复查 `天气很好`:补充区消失、仅剩 2 条服务端结果,说明结果由真实数据驱动。

## 3. 截图(`docs/phase21/shots/`)

| 文件 | 内容 |
|---|---|
| `1-cross-annotation-hit.png` | 整页:2 条服务端结果 + 「本地补充结果」分区 + 高亮的补充卡片 |
| `2-supplement-region.png` | 补充区特写:标注文案、标题、正文中两处跨批注边界的「天气很好」高亮 |

## 4. 已知限制(如实记录)

| 项 | 说明 |
|---|---|
| 扫描上限 100 条 | 只覆盖当前范围最近 100 条;更早的笔记若也跨边界仍可能漏。上限是性能取舍,不是全量保证 |
| 补充结果不分页 | 补充区一次性展示本次扫描的全部命中(≤100),不参与底部 `?page=` 分页 |
| 仅第一页触发 | 翻到第 2 页不再做补充检索,避免每个分页请求都多拉 100 条 |
| 标题命中 | 若搜索词只出现在标题里(且跨批注边界),标题本身高亮,补充卡片摘要为空 |
| 服务端仍是主路径 | 服务端 CEL 架构不变(CLAUDE.md §6.1);补充检索是补救层,不是替代 |

## 5. 文件所有权自查

任务书允许范围内:

- `src/lib/memos/workspace.ts` —— 触发条件、补充拉取、去重与摘要覆盖
- `src/lib/memos/supplement.ts`(**新增**)—— 剥标签纯文本、本地匹配、命中片段
- `src/app/page.tsx` —— 时间线列表取数处:接住 `supplementNotes`,决定空态
- `src/components/timeline-list.tsx` —— 补充结果独立成段 + 标注
- `src/components/timeline-empty.tsx` —— 仅改搜索空态一行提示:补充检索也翻过仍无命中时,不再说「跨批注边界的词可能搜不到」

新增验证脚本:`scripts/seed-phase21.py`、`scripts/cleanup-phase21.py`、`scripts/shot-phase21.mjs`。
**未改**:editor、render-extra、note 页、layout、CLAUDE.md,以及 vendored `src/components/ui/**`、`src/lib/ink/**`。

STATUS: DONE
