# 任务书:Phase 14a 详情页域(用户实测)

你是 p14a。先读 CLAUDE.md。三条用户反馈:

## 1. 去除提示文案
详情页底部「提示:在编辑器的『预览』里选中文字,可以加高亮、圈注、下划线、删除线或涂鸦。」整段删除(src/app/note/[uid]/page.tsx)。

## 2. 阅读页左侧有点空
详情布局左栏留白失衡。补平衡(不是堆装饰):正文列在宽屏居中更稳,或左侧纸签 TOC 已占位的情况下,主纸面与左缘间距对齐官方 PageSheet 版心;具体以截图对比官方 flip-card 页版心为准。

## 3. 返回按钮统一风格化
「← 返回时间线」未套统一手绘语言。改成与顶栏 logo/导航一致的风格(如 ll-swipe hover、纸片键帽或 kbd 样式),位置/间距对齐官方返回链接。

## 文件所有权
只许改:`src/app/note/[uid]/page.tsx`、`src/app/note/note.css`、`src/components/note/note-actions.tsx`。
不许碰:editor、render-extra、toc、shelf、layout、page.tsx(主页)、CLAUDE.md。

## 交付
1. 分支 feature/p14a;build/lint 过
2. 截图 docs/phase14a/shots/:去提示后详情页、返回钮新样式、宽屏版心平衡
3. docs/phase14a/FINDINGS.md STATUS: DONE;dev 3019;不合并
