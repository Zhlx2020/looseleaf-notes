# 任务书:Phase 39 图片宝丽来形制(红图钉+自动裁剪+看原图)
你是 p39。先读 CLAUDE.md、docs/phase13b/RENDER-FINDINGS.md。
## 用户要求(参照官网宝丽来:纸框+顶部红图钉+手写说明)
现状:src/components/annotation/render-extra.tsx 的 PolaroidFigure 已是宝丽来白框+手写说明,但:①无图钉 ②照片用 object-contain(不自动裁剪,留白)③需确认点击看原图。
## 修法(已核实可行)
1. Polaroid 组件本就透传 PaperProps:给 `<Polaroid>` 加 `fastener="pin" fastenerTone="Accent"`(FastenerKind 含 pin,tone Accent=红色) → 官方图钉形制
2. 照片 `objectFit` 由 contain 改 **cover**(自动裁剪适配 4:3 框,超长图取中),保留 aspect-[4/3] 与 max-h-[28rem] 上限;移除为 contain 加的那套 inline style 说明可一并简化
3. 点击看**原图**:核对 ImageLightbox 打开的是原始 src(未裁剪),如否修正;lightbox 里用 object-contain 展示完整原图
4. 可选加分:用笔记创建日期给 PolaroidImage 的 `date` 属性(官方那个橙色 '25 8 09 戳样式),从调用侧传入;若拿不到日期则不加
## 文件所有权
只许改:src/components/annotation/render-extra.tsx、src/components/annotation/note-content.tsx(如需传日期)、src/components/ui/polaroid.tsx(仅在必要时,不改上游样式基准)。
不许碰:editor、canvas、annotation-mark、shelf、note 页、timeline、CLAUDE.md。
## 交付
分支 feature/p39;build/lint;截图 docs/phase39/shots/(红图钉宝丽来+裁剪对比+lightbox 原图);FINDINGS STATUS: DONE;dev 3044;不合并
