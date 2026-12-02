# 任务书:Phase 41 笔记内嵌对话(官方 message 组件)
你是 p41。先读 CLAUDE.md、knowledge/looseleaf-kb/04-components.md。
## 需求
编辑笔记时可以插入一段对话(聊天记录)并渲染成官方聊天样式。零 HTML:用户只点按钮/写行文本。
## 设计(已裁决)
- 语法:围栏代码块 `chat`:
  ```
  ```chat
  我: 今天试了新的控制台。
  Ta: 效果如何？
  ```
  ```
  每行 `说话人: 内容`;说话人「我」→ Message align="end",其余 → align="start"
- 渲染:markdown 管线里识别 language=chat 的 code 块,交给专用组件渲染为官方 Message 行(气泡),不是代码块样式
- 编辑器:工具栏加「对话」按钮,插入 4 行骨架(我/Ta 各两行)于光标处(setRangeText 保撤销栈);既有「代码块」语言选择里也可以加 chat 选项(二选一,以体验为准)
## 组件接入
vendor(代理 127.0.0.1:10808,raw.githubusercontent.com/kevintngo/looseleaf/main/public/r/):
- `message`(registry:ui,依赖 chat-align lib + ink)→ src/components/ui/message.tsx
- `chat-align`(registry:lib)→ src/lib/chat-align.ts
- message-scroller **不必需**(静态笔记用不到自动滚动);如气泡列表长可后续加
头像:不要外链图片;用说话人首字纸贴/圆形章(纯 CSS/token)
## 渲染与边界
- 详情页 + 编辑器预览渲染一致;空行/缺冒号的行优雅降级为普通行(如整行文字气泡)
- 时间线摘要不得泄露 ```chat 语法(检查 deriveTitle/deriveSummary 对围栏的处理,必要时补)
- 消息内容仍走 sanitize 管线(文本而已,无 HTML 注入面)
## 文件所有权
只许改/建:src/components/ui/message.tsx(新)、src/lib/chat-align.ts(新)、src/components/annotation/chat-view.tsx(新)、src/components/annotation/render-extra.tsx、src/components/note/editor.tsx、src/lib/markdown-tools.ts、src/lib/memos/title.ts(如需)。
不许碰:canvas、shelf、note 页、timeline、layout、CLAUDE.md。
## 交付
分支 feature/p41;build/lint;截图 docs/phase41/shots/(编辑器插入骨架、详情页对话渲染、时间线摘要无泄露、375 窄屏);FINDINGS;STATUS: DONE;dev 3046;不合并
