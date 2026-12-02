# 任务书:Phase 47 首页整体构图(三席审美会统一裁决)
你是 p47。先读 CLAUDE.md、meetings/20261202-103141-home-composition/(三席原文)。以下处方已由主控统一裁决,**照做,不要重新设计**。
## 处方
1. **共同顶基线**:顶栏落底(y≈56)后留 **24px 桌面**再开始内容;三栏首张纸的上缘对齐同一条线——去掉右栏 aside 的 `pt-5`;左纸板(那是 p45 的活,别动 sidebar 文件)以它自身 self-start 为准,你只调**中栏与右栏**的起始内边距使其与左纸板上缘同线(y≈80)
2. **网格**:首页容器改为 `max-w-[1300px]` 居中 + `px-8`;三栏 `grid` 或 flex 列 `232px / minmax(0,1fr) / 240px`,栏距 `24px`(gap-x-6);删掉现有 max-w-6xl/px-4 那套;确保 1600 视口左右外边距对称;中栏内容宽 ≈716px
3. **卡片竖边笔直**:时间线卡片的撕裂变体只允许上/下边(torn top/bottom),**左右边必须笔直等宽**——先读 vendored `src/lib/ink/paper/edges.ts` / timeline 卡片变体参数,确认 torn 只咬横边;若当前配置会让竖边参差,把卡片外层统一固定宽度容器(`w-full` + `overflow-clip`?不要裁掉阴影)或调整 edge 配置实现"横边手作、竖边刀切"
4. **先整后散**:列表前 3 张卡强制整洁索引卡(seed 变体逻辑里加位置参数:index<3 强制 index-card;撕纸/pad 从第 4 张起)
5. **装饰预算**:右统计卡去掉顶部胶带(paper-stats 里 tape 相关);全屏保留长尾夹(左纸板)+ 桌面回形针(DeskObjects),共 2 件
6. **投影**:三栏纸统一使用同一档 card 阴影(有现成 token 用 token,没有就统一 className)
## 文件所有权
只许改:src/app/page.tsx(网格/内边距)、src/components/timeline-card.tsx(变体位置规则+竖边)、src/components/shelf/paper-stats.tsx(去胶带)、src/app/globals.css(如需投影 token)。
不许碰:shelf-sidebar-v2(p45 在改)、editor、render-extra、annotation、canvas、note 页、CLAUDE.md。
## 交付
分支 feature/p47;build/lint;**截图必须含 1600 视口整页**(三栏顶线对齐可见)+ 首屏 3 张整洁卡 + 第 4 张起撕纸;FINDINGS(每条处方落实值);STATUS: DONE;dev 3052;不合并
