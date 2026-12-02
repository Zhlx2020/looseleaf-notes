# 补充任务 2:图片插入(宝丽来样式)

用户指定。`Polaroid` 组件已 vendor 到 `src/components/ui/polaroid.tsx`(上游"宝丽来"组件:白色画框、厚底座、内凹窗口、手写说明文字,支持胶带/图钉/夹子固定)。

## 任务 F:笔记图片

### F1. Markdown 图片渲染

`note-content.tsx` 里把 `img` 映射为 `Polaroid`:

- `![说明](url)` → 宝丽来框,说明文字用 Polaroid 的 `label`(组件自己用手写字体渲染 label —— 这是"物件上的手写",不是正文,允许)
- 图片地址约束(Memos 的图床策略):只允许相对路径(`/file/attachments/...` 形式)与 `https:`,**拒绝 http: 与 javascript:** —— 渲染前校验,不合法就渲染成普通链接文字
- `sanitize` schema 放行 `img` 的 `src`/`alt`(检查 `markdownSchema.ts`,默认 schema 应该已放行 img,确认即可)
- 宽度:宝丽来默认尺寸,居中,**不要**占满正文列;每篇笔记图片 ≥2 张时垂直排列,间距 24px
- `seed` 用图片 URL 的 hash —— 同一张图框形稳定
- `date` 传笔记创建日期(可选,组件支持)

### F2. 编辑器插入图片

编辑器「写入」模式下加一个「插图」按钮(工具条或按钮组,位置自定):

- 点击 → 文件选择器(accept image/*)
- 走现有 `uploadAttachment`(src/lib/memos/client.ts)→ 拿到附件 → 光标处插入 `![附件名](/file/attachments/<id>/<filename>)`
- 上传中有进度提示(简单文字即可,不要 spinner 动画 —— reduced motion)
- 注意:此时笔记可能还是新建未保存状态 —— 先创建 memo 再插图,或提示"先保存再插图"(选简单方案并在汇报里说明)

### F3. 分享图里的图片(低优先级)

分享图(`shareNoteImage`)目前不渲染图片。如果时间允许:`<image>` 标签嵌附件 URL,**必须先在服务端把图片转成 data URI**(SVG-in-img 加载不了跨域资源),失败就跳过该图。做不完就明确说不做。

## 验收

- 一条含 2 张图片的笔记,详情页渲染出两张宝丽来(不同 seed 不同倾斜)
- `javascript:` / `http:` 地址被拒绝
- 编辑器能插图,插入后保存,重新打开图片还在
- 截图存 `docs/spike-polish/`

顺序:接在 BRIEF-richer 的 A/B 之后、D/E 之前。

---

# 补充任务 3:表格样式定版(用户指定)

表格渲染(任务 B)采用上游 Table 的 **sticky 表头**变体,用户已选定:

- 整张表是一张**纸片**(table.tsx 自带),表头用 `--ll-table-bg` 纸色 + 自身双线边框
- **`sticky` 表头**:滚动时表头保持原位 —— 正文表格超过约 6 行时启用
- 滚动容器高度 `max-h-72`(18rem),容器自带细滚动条
- 列头蓝色链接色、行铅笔分隔线、底部说明文字(caption)—— 全部是 table.tsx 自带,不要自己加
- 代码里给 Table 传 `sticky` 与 `containerClassName="max-h-72"`(看 table.tsx 实际 props 名,语义一致即可)
- 行数少的表格(≤6 行)不启用 sticky,直接平铺

更新任务 B 的验收:一条含 8+ 行表格的笔记,滚动时表头保持可见。
