# 任务书:Phase 38 画板纸纹 + typewriter 组件接入
你是 p38。先读 CLAUDE.md、knowledge/looseleaf-kb/03-chrome.md 与 02-rendering.md。
## 1. 画板背景补纸张肌理(用户:「画板背景缺少纸张的感觉」)
现状:@usememos/canvas 画布是纯色平铺(palette.paper),外层 Paper 有纸感但画布本身是平的。
修:在画布容器内叠一层**纸纹肌理**(pointer-events:none,不拦绘制),用已注入 :root 的 vendored 纹理变量(--ll-tex-fibre/--ll-tex-linen,见 globals.css 的 textureCssVars 注入)做 background-image 叠加;或把纹理绘制进 canvas 背景。二者择一,以"不损害绘制/导出"为准:①纸纹层不进入 .canvas.png 导出内容(导出保持白纸)或②若绘制进背景则与分享图一致。写明取舍。视觉目标:画布看起来是一张真纸(与全站纸感一致),不是白板。
## 2. typewriter 组件接入(官方组件,增加页面风格)
- vendor 官方 typewriter(public/r/typewriter.json,依赖 ink/use-live-motion 已 vendor)到 src/components/ui/typewriter.tsx 及其 recipe
- 用在**最多 2 处**装饰位(每屏 ≤1,不喧宾夺主):建议 ①首页空态标题(「这一册还没收进任何笔记」打字机效果)②首页横幅副题或「写一张」卡内的轻提示(择一);必须尊重 prefers-reduced-motion(官方组件已内置,确认),中文逐字用 Segmenter
- 不放在正文/阅读主路径(信息层不进手绘动画)
## 文件所有权
只许改:src/components/canvas/note-canvas.tsx、src/app/note/note.css 或 editor.css(如需)、src/components/ui/typewriter.tsx(新)、src/lib/ink/recipes/typewriter-ink.ts(新)、src/components/timeline-empty.tsx、src/components/new-note-card.tsx 或 chrome 横幅(择一)、globals(如需白名单同步)。
不许碰:editor 核心、render-extra、annotation、shelf-sidebar、note 页、CLAUDE.md。
## 交付
分支 feature/p38;build/lint;截图 docs/phase38/shots/(画板纸纹特写+与全站纸感对比、typewriter 两处效果、reduced-motion 下静止);FINDINGS(纹理不进导出的取舍);STATUS: DONE;dev 3043;不合并
