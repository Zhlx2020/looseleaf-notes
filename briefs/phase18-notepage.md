# 任务书:Phase 18 详情页微调(用户两条)

你是 p18。两条:

## 1. 页脚双横线(用户:「双横线看起来难受」)
NoteFooter(time·字数)上下各一条横线。只留**上方一条**(border-t),去掉其下缘第二条(查相邻 NoteActions/hint 区的 border 是否叠加),保证 footer 区域视觉单线。

## 2. 详情页标签样式对齐官方
官方 Related 形态:大标题+细横线+**蓝色下划线链接行**。详情页顶部标签(TagChip)改为官方链接行形态:蓝色下划线文字链接(去掉纸贴底/描边),hover 加深;点击筛选行为不变。保持与正文链接样式一致(ll-link)。

## 文件所有权
只许改:src/app/note/[uid]/page.tsx、src/app/note/note.css、src/components/note/toc 相关如需。
不许碰:editor、render-extra、shelf、timeline、layout、CLAUDE.md。

## 交付
1. 分支 feature/p18;build/lint 过
2. 截图 docs/phase18/shots/:单线页脚、官方式标签行
3. docs/phase18/FINDINGS.md STATUS: DONE;dev 3023;不合并
