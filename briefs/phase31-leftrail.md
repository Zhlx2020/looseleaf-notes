# 任务书:Phase 31 详情页左栏信息化(用户澄清:要实质内容/装饰,不是放 TOC)
你是 p31。先读 CLAUDE.md、knowledge/looseleaf-kb/03-chrome.md、docs/phase25/FINDINGS.md。
## 用户原话
「左侧空不是让你把 TOC 放在左上,是让你加一些实质性的东西或者装饰风格统一化」。且当前左置 TOC 有一个黑色方块边框(渲染 bug)。
## 任务
1. **TOC 回归右侧**(官方位置):撤掉 p25 的左置;toc.tsx 内部定位改回 `absolute top-0 left-full ms-6 ...`(右置,sticky 保持);page.tsx <Toc> 不传定位 className。**同时修掉黑色方块边框**——查明来源(疑似 Paper/ink 边框或 focus outline 被拉伸),确保右侧 TOC 无黑框、与官方 slip 纸签一致。
2. **左栏做「信息栏」**(xl 宽屏):在纸左侧留白放一张信息纸卡(官方组件,平贴不旋转,每屏装饰≤2):
   - 元信息:创建时间/字数/所属分册/标签(小字,正文层字体)
   - 「同一册」相关笔记:同分册最近 3 条(标题+时间,链接),点击跳转——实质导航填充
   - 装饰:一枚回形针固定(scrap 风格)或不加
3. 布局:正文纸居中,左信息栏 absolute right-full(对称于右 TOC),均在 xl 显示;<1280 全隐
4. 验收:xl 截图(左信息栏+右 TOC 并存、无黑框、视觉平衡)、点击相关笔记跳转、375/窄屏不受影响
## 文件所有权
只许改:src/app/note/[uid]/page.tsx、src/components/note/toc.tsx、src/app/note/note.css、新增 src/components/note/note-meta-rail.tsx。
不许碰:editor、render-extra、shelf、timeline、layout、CLAUDE.md。
## 交付
分支 feature/p31;build/lint;截图 docs/phase31/shots/;FINDINGS(黑框根因);STATUS: DONE;dev 3036;不合并
