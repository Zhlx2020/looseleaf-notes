# 任务书:Phase 24 卡片形制配比调整(用户指定)
你是 p24。p19 给时间线卡片做了 seed 混排(当前约 70% 索引卡/20% scrap/10% pad)。用户明确指定新配比:
- 撕纸 scrap:50%
- 便签本 pad:40%
- 索引卡 index-card:10%
## 任务
1. 修改 timeline-card 的 seed→variant 分布逻辑,精确实现 10/50/40(seed 哈希取模,顺序无所谓,比例要对;同卡刷新不变)
2. 视觉检查:三种形制在高占比下的可读性(标题/摘要/页脚 chips 在 scrap/pad 上的排版不破);pad 有横线时摘要文字对齐横线基线
3. 截图:一屏卡片流展示新配比(数出三种形制数量佐证)、scrap 特写、pad 特写、375 窄屏抽查
## 文件所有权
只许改:src/components/timeline-card.tsx、src/components/index-card.tsx(如需变体参数)。
不许碰:editor、new-note-card、timeline-empty、shelf、note 页、CLAUDE.md。
## 交付
分支 feature/p24;build/lint;截图 docs/phase24/shots/;FINDINGS(实际比例统计:随机抽 20 卡数三种形制);STATUS: DONE;dev 3029;不合并
