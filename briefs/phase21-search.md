# 任务书:Phase 21 搜索补充检索(终审会裁决的第一优先项)
你是 p21。先读 CLAUDE.md §5 与终审会 meetings/20261201-181853-final/r1.txt。
## 背景
服务端 CEL content.contains 对跨批注边界的词(如圈注把"天气"框住,搜"天气很好")静默搜不到——终审认定为最易踩的静默失败(用户以为笔记丢了)。
## 任务
在现有服务端搜索之外,加**客户端补充检索**:
1. 搜索无结果或结果少于阈值时,拉取当前用户可见的笔记标题+正文(剥离 HTML 标签与批注壳后的纯文本;范围遵循当前分册/标签限定),在本地做 case-folded 子串匹配
2. 命中结果与高亮用现有 HighlightMatches 同款;列表上方明确标注「本地补充结果(跨批注边界的词也能命中)」——诚实,不与服务端结果混排
3. 性能:本地匹配只在补充路径执行,限制拉取量(如当前视图最近 100 条);不拖慢正常搜索
## 文件所有权
只许改:src/lib/memos/workspace.ts、src/app/api/memos/route.ts(如需)、src/components/shelf/shelf-search.tsx、时间线列表取数处、新增补充检索工具。
不许碰:editor、render-extra、note 页、layout、CLAUDE.md。
## 交付
分支 feature/p21;build/lint 过;截图 docs/phase21/shots/(跨批注搜索命中+标注);FINDINGS STATUS: DONE;dev 3026;不合并
