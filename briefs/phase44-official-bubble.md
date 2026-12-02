# 任务书:Phase 44 对话改用官方 bubble(用户:对话明显没官方样式)
你是 p44。先读 CLAUDE.md、docs/phase41/FINDINGS.md。
## 问题
p41 的 ```chat 渲染用了自定义 Tailwind 气泡(bg-sticky-yellow 等),**不是官方样式**。官方对话 = `message` 骨架 + **`bubble` 组件**:手绘毛毡笔描边+固体填充(发送=蓝、对方=灰/高光),形状 cloud/note/sticky,带手绘尾巴。
## 任务
1. vendor(代理 127.0.0.1:10808,raw.githubusercontent.com/kevintngo/looseleaf/main/public/r/bubble.json):
   - src/components/ui/bubble.tsx
   - 其 files 内的 src/lib/ink/recipes/bubble-ink.ts(及 JSON 列出的任何文件)
2. 重写 chat-view.tsx 使用官方组合(删掉所有自定义气泡样式):
   - `MessageGroup` > `Message align={isMe ? "end" : "start"}` > `MessageAvatar`(首字纸贴)
   - `MessageContent` > `MessageHeader`(说话人名)> `Bubble variant + shape + pen` > `MessageText`(内容)
   - 我:align=end, Bubble 用官方"发送"色(pen="you"/variant 对应蓝色);对方:align=start, variant="muted"(灰)。shape 可按 seed 在 cloud/sticky 交替(轻微丰富)
3. 保留 p41 的语法/编辑按钮/摘要不泄露;375 气泡 ≤80% 宽;reduced-motion 由 ink 组件默认处理
4. 视觉验收:与官网 message 文档截图同构(手绘描边气泡、尾巴、对齐),截图对比
## 文件所有权
只许改/建:src/components/ui/bubble.tsx(新)、src/lib/ink/recipes/bubble-ink.ts(新)、src/components/annotation/chat-view.tsx、src/lib/markdown/annotate.ts(如需)。
不许碰:其他一切(CLAUDE.md 白名单主控补)。
## 交付
分支 feature/p44;build/lint;截图 docs/phase44/shots/(详情对话=官方气泡形态、我/对方对比、375);FINDINGS;STATUS: DONE;dev 3049;不合并
