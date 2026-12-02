# 补充任务:富文本渲染能力(用户指定,优先级最高)

用户看过 Looseleaf 官方文档站的截图,要求笔记渲染具备以下能力。**优先于 BRIEF 里的其他任务**。

## 已为你准备好的东西

- `src/components/ui/code-block.tsx` —— 上游的"打字纸"代码块(文件名打字机字体、双色色带语法高亮、行号、diff 模式),已 vendor
- `src/components/ui/table.tsx` —— 手绘铅笔线表格(表头双线、行悬停高亮),已 vendor
- `src/lib/code-highlight.ts` —— 语法高亮器,已 vendor
- `src/components/ui/tabs.tsx` —— 面板切换,已在仓库

## 任务 A:代码块(GFM fenced code block)

笔记正文里的 ```ts ... ``` 代码块要渲染成 `CodeBlock` 组件:

- `note-content.tsx` 的渲染管线里,把 `pre > code` 替换成 CodeBlock(用 react-markdown 的 `components` 覆盖)
- 语言从 fence 标记取(ts/tsx/js/jsx/css/json/bash),没有语言就不高亮,只显示纸框
- **sanitize schema 要放行必要的结构**(现在 `markdownSchema.ts` 没放行 `pre`/`code` 的 class,而高亮器会写 `language-*` class 到 code 上)—— 检查并放行,注意只放行 class,不放行 style
- 代码块属于"密集区域":**不要**给它的外框再加胶带/贴纸(宪法 §3.2-4)
- CodeBlock 自带深色代码底,这与"纸恒浅色"不冲突(它是纸上的物件,不是纸本身)

## 任务 B:表格(GFM table)

- GFM 表格已被 remark-gfm 解析,但 `markdownSchema.ts` **没放行 table/thead/tbody/tr/th/td**,会被剥掉 —— 放行它们(只放行结构标签与 align 属性,不放行 style/class)
- 用 react-markdown 的 `components` 把 table 系列映射到 `Table` / `TableHeader` / `TableBody` / `TableRow` / `TableHead` / `TableCell`(看 `table.tsx` 实际导出的 API)
- 表格**不要**套 Paper / 胶带 —— 上游的做法就是点阵纸底 + 铅笔线,组件自带
- 宽表在窄屏下横向滚动(不要挤压换行)

## 任务 C:多面板切换

两处用 Tabs:

1. **编辑器** `/note/new`:`tabs` 切「写入 / 预览」(布局规格 §3.11 已定,照做)
2. **详情页笔记原文**(可选):如果正文较长,页首放「排版视图 / 原文」切换 —— 排版视图是默认;原文视图显示 Markdown 源码(用 CodeBlock 无语言渲染)。低优先级,时间不够可以不做,但要在汇报里说明

## 任务 D:侧边索引(On this page)

详情页右侧放一张"便签纸"风格的目录(参考上游文档站的 On this page):

- 从正文的 H2/H3 提取标题列表(渲染时已知,不用再解析)
- 便签样式:小纸片 + 微倾斜 + 胶带一角,`hidden @xl:block`(窄屏隐藏)
- 点击平滑滚动到对应标题;当前所在章节高亮(IntersectionObserver 或滚动监听,简单实现即可)
- **不占正文列宽**:详情页正文 640px 布局不变,索引用绝对定位放在右侧留白区(1440 布局有足够空间)

## 任务 E:上一篇 / 下一篇

时间线页与详情页底部:

- 详情页底部:虚线分隔线下方,左右两个方向的手绘箭头 + 相邻笔记标题(参考上游 Related 区的做法:箭头 + 文字链)
- 数据:用现有 `listMemos` 按时间排序后取当前条目的前后条(在服务端取,不用新 API)
- 边界情况:第一篇没有"上一篇"、最后一篇没有"下一篇",缺省侧留空
- 样式克制:这就是两个文字链 + 手绘箭头,不要做成卡片

## 顺序与验收

1. 先 A、B(渲染核心),再 D、E,最后 C
2. 每项完成就 `pnpm build` + 截图存 `docs/spike-polish/`
3. 全部完成后按 BRIEF 原任务继续(新建入口、集成画板、打磨)

**代码块与表格属于正文层的信息结构,本身不是"手绘装饰"** —— CodeBlock 的打字机字与 Table 的铅笔线是上游组件自带的,直接用,不要叠加其它装饰。
