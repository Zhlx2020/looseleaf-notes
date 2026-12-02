# 任务:Phase 5 —— 打磨与终验

## 背景

手绘风笔记应用。Memos 后端 + Next.js 16 + Looseleaf 前端。Phase 1-4 已完成。

本阶段**不���新功能**,是把已有东西收干净、收到能交付的状态。

## 必须先读

1. `CLAUDE.md` —— 项目契约(风格宪法、配色、深色策略)
2. `docs/decisions/2026-11-30-design-review.md` —— 四模型评审结论
3. `docs/spike-findings.md` —— Memos 实测契约

## 任务 0:补齐产品缺口 —— 新建与编辑(最高优先级)

**到 Phase 4 结束,UI 上没有任何"新建笔记"的入口。** 后端有 `POST /api/memos`,但用户只能看不能写。这是产品级的洞,必须先补。

按 `CLAUDE.md §3.11` 与 `docs/decisions/2026-11-30-layout-spec.md` 实现:

1. **新建入口**:时间线置顶的一张**空白卡**(不是悬浮按钮)。高 88px、内边距 20×24px、左侧 24px 手绘铅笔、「写一张」18px/600、右侧快捷键提示「N」。整卡可点。
2. **编辑器** `/note/new`:纯 Markdown 单栏,Tabs 切「写入 / 预览」。**必须有预览** —— 批注只能加在渲染后的文字上。纸宽 840px、编辑区 680px、17px/32px、不设标题框、400ms 防抖自动保存。
3. **空状态**:一张已展开的空白卡(560×300),「纸上还空着。」+「先写一句,标题会自己长出来。」+「写下第一张」按钮,**光标已在闪**。
4. **示例**:空状态放「看看批注示例」打开**本地只读样张**(不写 Memos);点「写一张」时编辑器**预填含批注的示例内容**。
5. **两个流失点防护**:详情页常驻批注提示(不只在选中时出现);编辑器 placeholder 用「从今天卡住我的一件事写起…」,保存成功盖「SAVED」小圆章而不是 Toast。

## 任务 1:集成 Phase 4 的交付

Phase 4 交付了**自包含的组件与 API**(没有自己接线),你要把它们接进产品:

- 把画板组件接进 `/note/[uid]`(笔记页里"在这条笔记上画"的入口)
- 把分享图按钮接进笔记页与时间线卡片
- 具体 API 形态看 `src/components/canvas/` 与 `src/lib/share/` 的实际导出,不要猜
- 接入时遵守下面的样式约束:画板本身已经是强视觉元素,**不要再叠加贴纸和胶带**

## 打磨项(按优先级)

### 1. 深色桌面 + 恒浅纸

- 桌面/画布背景跟随 `prefers-color-scheme`:浅色时 `#EDE7D9`,深色时 `#2A2723`
- **纸永远是浅色**(`#FAF6EC`),描边色绑定纸色、不跟主题走
- 不要把纸色做成可切换的 token
- 深色桌面下纸的投影要重新调(浅纸上很淡的投影在深底上会看不见)

### 2. 装饰数量收敛

- 契约:每卡 ≤1 个装饰,**每屏 ≤2-3 个**
- 实测问题:一屏 7 张卡出现了 4 个贴纸,超了
- 办法自定(分页/虚拟化/限制首屏渲染数量/或调整阈值),但结果要满足上限

### 3. 错误态分层

- 现状:原始错误与内网地址直接显示在主视图(`无法连接 Memos(http://localhost:8081):fetch failed`)
- 要:友好提示在上,技术细节收进可展开的"详情";危险操作(删除确认)不用手绘风

### 4. 密度与可访问性

- 沿用 Looseleaf 的 `--ll-*` 体系,提供 `calm` 档用于长时间阅读
- `prefers-reduced-motion` 下 hover 的位移/缩放要收敛
- `forced-colors`(Windows 高对比度)下焦点环必须可见
- 所有交互件对比度 ≥ AA

### 5. 移动端降级

- **只做"可读不崩"的降级布局,不做触屏手绘交互**(拖拽/缩放在触屏上不可用)
- 时间线在窄屏下卡片要能正常堆叠,贴纸不能压住正文

### 6. 性能预算

| 指标 | 预算 |
|---|---|
| 单个 memo 首屏 JS | < 200 KB gzip |
| 一屏 12 张卡的 DOM 节点 | < 1500 |
| 交互延迟 | < 100 ms |

实测当前值,超了就优化。

### 7. 视觉回归

- 截图基线存 `docs/baseline/`
- 每个打磨项改完重新截图对比

## 文件所有权

**你独占**:
```
src/app/globals.css
src/app/layout.tsx
src/components/timeline-*.tsx
src/components/index-card.tsx
src/components/timeline/**
src/components/note/**
```

**不许改**:
```
src/lib/memos/**      ← Phase 1/2
src/lib/markdown/**   ← Phase 3
src/components/annotation/**  ← Phase 3
src/lib/canvas/**     ← Phase 4
src/lib/share/**      ← Phase 4
src/components/canvas/**      ← Phase 4
src/app/api/**        ← Phase 1
src/lib/ink/**        ← vendored 上游源码
src/components/ui/**  ← vendored 上游源码
```

如果确实需要改共享层,**在对话里说明,不要直接改**。

## 验收标准

1. `pnpm build` 通过、`pnpm lint` 通过
2. `bash ../verify.sh` 八项全过(build / lint / **PAT 未出现在 .next/static** / 客户端组件不引用服务端模块 / Looseleaf 组件白名单 / 正文未绑定 Kevin Sans / 关键路由存在 / 截图)
3. 深色桌面下纸仍是浅色,文字清晰,投影可见
4. 一屏装饰数量 ≤3
5. 错误态有友好提示 + 可展开详情
6. 窄屏(375px)下不崩、不重叠
7. reduced-motion 与 forced-colors 截图存档
8. 性能实测值写进 `docs/spike-polish/FINDINGS.md`
9. 截图基线存 `docs/baseline/`

## 交付

- 改动留在工作树里,**不要提交**
- 最后一段话汇报:每项打磨的实测结果、性能数字、遗留问题
