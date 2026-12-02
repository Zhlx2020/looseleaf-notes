# 任务书:Phase 50 列表要点符号对齐官方(橙色)
你是 p50。用户:「列表没有用官方橙色圆点风格」。
## 已核实
官方文档列表的要点/序号用 `--ll-marker #df6b3c`(橙);我们 `src/components/annotation/list-item.tsx:48` 的圆点/对勾是 `Icon tone="doodle"`(灰铅笔色)。
## 任务
1. `list-item.tsx`:圆点/对勾改官方橙色——`tone` 换 marker 色(查 vendored Icon 是否支持 tone="marker"/颜色 prop;不支持就用 className `text-marker` 或 style color: var(--ll-marker))
2. 有序列表数字风格同步检查:官方 `ol` 序号是 `marker:font-script marker:text-marker`(手写字体+橙)——中文数字场景按宪法用系统字体,但**颜色**对齐 text-marker
3. 深色抽查(纸恒浅色,橙点应仍清晰)
## 文件所有权
只许改:src/components/annotation/list-item.tsx、src/app/note/note.css(如需)。
不许碰:其他一切。
## 交付
分支 feature/p50;build/lint;截图 docs/phase50/shots/(ul 橙点、ol 橙色序号、深色抽查);FINDINGS;STATUS: DONE;dev 3055;不合并
