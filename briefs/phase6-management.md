# 任务书:Phase 6 笔记管理体系

你是 phase6 agent,在隔离 worktree 中工作。先读 `CLAUDE.md`(项目宪法,含 Memos 契约与风格宪法),再读 `docs/decisions/2026-11-30-ia-spec.md`(本轮的完整决策记录)。两者冲突时以 CLAUDE.md 为准;ia-spec 是本 phase 的详细规格。

## 目标

把「时间线 + 新增 + 删除」升级为「分册分类 + 易于管理」的笔记管理体系:纸签侧栏、space 过滤、管理动作、服务端搜索、标签 UI。全部在 `/` 首页与现有详情页上改造,不新建独立阅读面板(第三轮会议已裁决:两栏 + 独立详情页)。

## 第 0 项:先修 title.ts 的两个已验收 bug(必做,最先做)

时间线终验截图 `shots/final-1-timeline.png`(主仓根目录,通过 --add-dir 可读)暴露:

1. **标题 HTML 残留**:卡片标题直接显示 `<span data-annot="underline">`、`</span>` 等原始标签。
2. **围栏标题**:代码围栏笔记的标题派生成 ` ``` `。

修改 `src/lib/memos/title.ts` 的 `splitNote`(deriveTitle/deriveSummary 共用它):

- **标题行选取**:跳过围栏标记行(`/^(```|~~~)/`);候选行先剥内联 HTML 标签(`/<[^>]+>/g`),剥完为空则继续找下一行;标题输出前同样剥标签
- **摘要 body**:现有清理(HTML 注释、markdown 符号)之外,再剥内联 HTML 标签;围栏标记行不进摘要
- **行为约束**:`stripTitleLine` 不动(详情页渲染管线自己处理标签);heading 检测逻辑保持在剥标签之前判断(`# ` 前缀);空笔记仍回「无标题」
- 自验样例:`第一行<span data-annot="underline">\n第二行 </span>第三行` → 标题「第一行」摘要「第二行 第三行」;`` ```ts\nconst a = 1 ``` `` → 标题不得是 ` ``` `

## 主体任务(ia-spec「实施切分」五项)

### 1. 纸签侧栏

- 桌面左侧窄侧栏:牛皮纸索引签竖向错位叠放、顶部短胶带、显示笔记数
- 选中签向外抽出 4-6px 并轻微旋转;「全部」= 顶部牛皮纸签、「散页」= 灰白纸、「归档」= 收纳盒
- 分册 CRUD:「+ 新分册」行内输入 + 淡彩选择;重命名/删除走签上 hover `⋯`;删除确认框明示「N 条笔记将移到散页」,不级联删
- 散页 = space 为空的笔记,不可删不可改名

### 2. 列表接入 space 过滤

- 首页 = 「全部」:置顶区 + 时间倒序(现有时间线升格为默认视图)
- 侧栏点分册 → CEL `space == 'spaces/x'`;散页 → `space == null`(**注意:`space != null` 会 400,只支持非否定等值比较**)
- 「归档」独立入口:`state=ARCHIVED`;默认列表不显示归档笔记
- 列表组件接收 space 与搜索词参数;保留索引卡样式与状态贴纸

### 3. 管理动作

- 置顶:卡片 hover 图钉 / 详情页图钉(`pinned` 字段)
- 卡片与详情页 `⋯ → 移至分册`(v1 不做拖拽)
- 归档/删除走 `⋯` 菜单,删除项置底标红
- **删除笔记 = 严肃确认框**:灰白底、正文字体、红色实心删除钮、默认聚焦取消,**无任何手绘元素**(这是全站唯一非手绘 UI,规格来自 ia-spec §4);成功后 5 秒撤销 toast
- 更新用 `updateMask`(query 参数)+ 扁平 Memo 体,契约见 CLAUDE.md §5

### 4. 搜索(服务端)

- 列表顶部常驻搜索框,范围随当前分册(「全部」= 全局)
- 200ms 防抖 → CEL `content.contains("词")` 组合 space/state/`parent == null` 拉取;服务端 Unicode case-folded,中文可用
- 前端只做命中高亮(列表摘要层;详情页可选)。参考官方 search-match.ts 的 case-folded 定位思路
- 含引号的输入剥引号或拒搜(contains 参数不支持转义,含引号会 400)

### 5. 标签

- 侧栏底部可折叠「常用标签」Top 10,点击筛选(`"tag" in tags`)
- 编辑器输入 `#` 触发已有标签补全(**零 HTML 原则**:标签是纯 markdown 文本,用 setRangeText 插入,保持撤销栈,参考现有批注包裹的 toggle 实现思路)
- 详情页顶部显示提取出的标签(小纸贴),可点筛选

## 硬约束

- 分支上工作,不碰 master;不装新依赖(除非纯必要,先在 FINDINGS 说明理由)
- 视觉走 `--ll-*` token,组件只用白名单内既有组件;新 UI 用现成手绘原语拼
- dev server 跑 3004 端口(worktree 内 `pnpm dev --port 3004`);MemOS 后端已在本机 8081,PAT 见 CLAUDE.md 环境节
- 测试数据自造:可用 PAT 调 API 建 2-3 个分册、若干带标签笔记;不要动用户已有笔记以外的真实数据,造的数据打明显标记(如「测试-」前缀),收尾清理
- Memos 疑难先查 CLAUDE.md §5 与 docs/spike-findings.md,不要凭 proto 直觉写

## 交付与验收

1. 全部提交到 `feature/phase6` 分支(分阶段 commit 即可)
2. `pnpm build` 与 `pnpm lint` 通过
3. 截图存 `docs/phase6/shots/`:纸签侧栏全景、全部视图、散页视图、归档视图、搜索命中高亮、删除严肃确认框、详情页标签贴、新分册行内输入
4. 写 `docs/phase6/FINDINGS.md`:做了什么/截图清单/自验结果/遗留问题/与 ia-spec 的偏差(如有偏差,写明原因)
5. **不合并** —— 合并由主控验收后执行

完成后在 FINDINGS.md 末尾写一行 `STATUS: DONE`。
