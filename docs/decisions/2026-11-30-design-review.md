# 决策记录:设计评审会议(2026-11-30)

## 怎么开的

同一份议题(实测观察 + 已有约束 + 8 个具体问题)并行发给 5 个模型,各自独立回答:

| 成员 | model id | 延迟 |
|---|---|---|
| kimi | `auto/kimi-k3.1-pro` | 5.0s |
| glm | `auto/glm-5.4` | 5.8s |
| qwen | `trae/qwen3.8-max` | 6.8s |
| deepseek | `auto/deepseek-v4-pro` | 3.9s |
| chair | `group/best` | 10.0s |

原始回答在 `meetings/20261130-151441/`。机制见 `meet.sh`。

## 议题的背景事实(全部实测,不是推测)

视觉验证 spike 的结果:

- 浅色底下,纸纹 / 手绘描边 / 胶带 / 回形针 / 图钉 / 订书钉 / 长尾夹**全部正常渲染**
- 中文正文 + 高亮 / 下划线 / 圈注 / 删除线**位置贴合,未见明显垂直偏移**
- **浏览器控制台 0 条 error / warn** → SSR hydration 风险未发生
- **深色底下**:纸面变成深灰石纹 + 白字,**手绘描边几乎看不见**,高亮变成芥末黄 → 整体冲突

## 四家一致的三条

1. **中文标题不用拉丁手写体。** `font-hand` / `font-script` 是拉丁手写体,中文必然 fallback,结果是"手写拉丁 + 宋体正文"的割裂,比全用正常字体更糟。手绘感交给**装饰**(标题下的手绘线、印章、斜箭头)与**印刷质感**(`ll-riso` 是 `text-shadow` 偏移,不依赖字形轮廓,中文可用)。
2. **深色里纸必须是浅色。** "黑纸白描边是黑板,不是笔记" —— 描边色绑定纸色、不跟主题走,纸恒浅色时深浅桌面复用同一套描边,零额外维护。
3. **`==` / `~~` 这类自造 Markdown 语法要放弃。** `==` 不是 CommonMark 也不是 Memos 语法(实测:Memos 的 memo 扩展只有 math / footnotes / tags / mentions / codeHighlight / mermaid),第三方客户端会露出字面 `==`;CJK 引号还会触发 flanking 规则不配对。

## 关键实测:Memos 的 sanitizer 决定了用什么标签

`web/src/lib/html-sanitize-schema.ts`:

- `ALLOWED_TAGS` 含 `s` `del` `span` `strike` `strong`,**不含 `mark` 和 `u`**
- `ELEMENT_ATTRIBUTE_PREFIXES = { span: ["aria-", "data-"] }`

所以:**`span` + `data-annot` 是唯一能在 Memos 官方 UI 里也完整存下批注语义的形式**。`<mark>` `<u>` 在我们的前端能用,但在 Memos 那边会被剥掉。

## 已采纳的决策

| # | 决策 | 依据 |
|---|---|---|
| 1 | 标题文字不手绘,手绘感交给装饰 + `ll-riso` | 四家一致 |
| 2 | 批注存为 `<span data-annot="circle|highlight|underline|scribble">` 与 `<s>` | 四家一致 + Memos 白名单实测 |
| 3 | 纸恒浅色,深色只作用桌面;桌面跟随系统,v1 不做开关 | 四家一致方向,取 qwen 的零维护方案 |
| 4 | 配色:纸 `#FAF6EC` / 墨 `#292723` / 强调 `#9A3E16` / 高亮 `#F2D76B` / 危险 `#A61B1B` | 三家暖色系胜出(墨蓝偏办公软件) |
| 5 | 手绘只上"壳",不进"信息" | qwen 的一句话规则 |
| 6 | 每卡 ≤1 个装饰,每屏 ≤2–3 个;贴纸每屏最多一个且仅宽屏 | 四家一致 + 上游 `cta-01` 做法 |
| 7 | 危险操作(删除确认、报错)不用手绘风 | qwen |
| 8 | 批注渲染前必须 sanitize(白名单标签 + 白名单属性,剥离事件属性与 style) | 安全,正文可能来自 AI 生成 |

## 上游最佳实践(Looseleaf 官方 `cta-01`)

作者自己的排版范本,已写进 `CLAUDE.md §3.4`:

- 每个物件是具体的东西(`Ticket` 带副券 stub、`Notebook`、`IndexCard`),不是通用卡片
- 副券承载次要信息(Mascot `size={84}` + 编号 `tracking-widest`)
- 间距用 container query(`@container` + `@xl:`),不是断点
- 贴纸 `pointer-events-none absolute` 压在容器外角落,`hidden @xl:block`
- seed 按业务 id 分配,同 seed 形状稳定、异 seed 各异
- 字体角色分工:`font-hand` 手写 / `font-script` 书法 / `font-type` 打字机 / `ll-num` 数字 / `ll-riso` 孔版印刷质感

## 被推翻的我的原判断

| 原判断 | 改成 | 为什么 |
|---|---|---|
| 批注用 `==高亮==` 自造语法 | 标准内联 HTML | `==` 非标准,客户端露源码,嵌套/转义/搜索脆 |
| 标题可以手写 | 标题文字也不手绘 | 拉丁手写体对中文必然 fallback |
| 深色"以后再说" | 桌面跟随系统,纸恒浅色 | 这是零成本的,不做才是浪费 |

## 未决 / 待实测

- `getClientRects()` 在批注跨 `<strong>` 或链接时可能返回覆盖整行的单一大矩形,笔迹会盖到相邻内容。需用 `Range.selectNodeContents()` 取 TextNode 矩形再按行合并。**spike 只在纯文本段落上验过,没验跨行内元素。**
- 字体加载完成后是否重算(`document.fonts.ready` 之后)—— qwen 提醒,待验。
- `ll-riso` 套印错位在中文标题上的实际观感 —— 待验。
