# 任务书:Phase 19 首页增强(用户方案:卡片纸变体混排 + 桌面物件)

你是 p19。先读 CLAUDE.md、knowledge/looseleaf-kb/03-chrome.md 与 02-rendering.md(官方 Paper 的 stock/edge/fastener 精确用法,--add-dir 可读)。

## 1. 首页卡片纸变体混排(用户提的方案,主控裁决:seed 混排非统一)
- 时间线卡片用官方 Paper 的 stock/edge 变体做 seed 混排:多数保持索引卡;seed 命中的少数卡用 scrap(双端撕边+paperclip)/pad(撕边顶+横线)变体
- 比例约 70% 索引卡 / 20% scrap / 10% pad,seed 决定(同卡同变体,刷新不跳变)
- 卡内排版不变(标题/摘要/页脚 chips),只换纸的形制

## 2. 桌面物件(官方 desk-objects)
- 桌面角落加 aria-hidden 物件:一枚回形针、一处咖啡渍(官方 desk-objects ["clips","coffee"] 的等价实现,SVG 走 token 色)
- 每屏 ≤2 件,375 窄屏不出现

## 3. 空态 mascot 复查
- 空态 mascot 已合并(p13a-3);若与 Empty 组件的搭配有视觉冲突,微调

## 文件所有权
只许改:src/components/timeline-card.tsx、src/app/page.tsx、src/app/globals.css(桌面物件)、新增 desk-objects 组件。
不许碰:editor、render-extra、note 页、shelf-sidebar、layout、CLAUDE.md。

## 交付
1. 分支 feature/p19;build/lint 过
2. 截图 docs/phase19/shots/:混排卡片流(三种形制)、桌面物件、375 无物件、深色
3. docs/phase19/FINDINGS.md STATUS: DONE;dev 3024;不合并
