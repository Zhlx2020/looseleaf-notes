# 任务书:Phase 25 详情页 TOC 左置修复(左侧空间题)
你是 p25。用户反馈详情页左侧仍然空、TOC 挂在右上。
根因已核实:toc.tsx:93 内部定位 `absolute top-0 left-full ms-6`(右置),page.tsx:92 又传 `absolute top-0 right-full me-6`(左置);tailwind-merge 不认为 left/right 冲突,两者都保留,CSS 过约束下 left 胜 → 最终右置。
## 任务
1. toc.tsx 内部定位改为左置:`absolute top-0 right-full me-6 hidden h-full w-52 xl:block`(与 p14a 意图一致)
2. page.tsx 的 <Toc> 不再传定位 className(只传 headings),避免双重定位
3. 验:xl 视口详情页截图——TOC 纸片在**纸左侧留白**,sticky 跟随(滚动后仍可见),点击锚点正常;1280 以下隐藏
4. 顺带确认左置后正文居中和左侧不再空荡
## 文件所有权
只许改:src/components/note/toc.tsx、src/app/note/[uid]/page.tsx。
不许碰:其他一切。
## 交付
分支 feature/p25;build/lint;截图 docs/phase25/shots/(xl 详情页左置 TOC、滚动跟随);FINDINGS STATUS: DONE;dev 3030;不合并
