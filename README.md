# 活页纸 Looseleaf Notes

A notes app that looks like loose sheets on a desk, backed by a real note-taking system.
一个手绘活页纸风格的笔记应用。界面像摊在桌上的一叠纸，下面是完整的笔记系统。

- Frontend: Next.js 16 + React 19 + Tailwind CSS 4
- Backend: [Memos](https://www.usememos.com/) (MIT-licensed self-hosted notes)
- Hand-drawn UI: [Looseleaf](https://kevintngo.github.io/looseleaf/) components vendored in the repo

## 界面 / Screenshots

### 首页 / Home

![首页](./screenshots/home.jpg)

左侧分册，中间笔记，右侧统计。页面固定，仅中间列表滚动。
Books on the left, notes in the middle, stats on the right. Only the middle column scrolls.

### 笔记详情 / Note

![笔记详情](./screenshots/note.jpg)

高亮、圈注、下划线、删除线、涂鸦、代码块和贴纸放在同一页上。
Highlights, circles, underlines, strikethrough, scribbles, code blocks and stickers on one page.

### 编辑器 / Editor

![编辑器](./screenshots/editor.jpg)

左边写，右边即时预览。工具栏插入批注、代码、表格、对话和图片，不用手写 HTML。
Write on the left, preview on the right. The toolbar inserts annotations, code, tables, chats and images without hand-writing HTML.

### 画板 / Drawing board

![画板](./screenshots/canvas.jpg)

在纸上直接画，保存后作为图片插入笔记正文，纸纹与屏幕一致。
Draw on the paper; saving inserts the image into the note, with the same paper texture as on screen.

### 气泡对话 / Chat

![对话](./screenshots/chat.jpg)

用 ```chat 写一段对话，渲染成左右两侧的聊天气泡。
Write a chat block with ```chat and it renders as left/right speech bubbles.

## 快速启动 / Quick start

需要 Node.js 18+ 和 pnpm。Requires Node.js 18+ and pnpm.

```bash
# 1. 安装依赖 / Install dependencies
pnpm install

# 2. 启动 Memos 后端（端口 8081）/ Start the Memos backend (port 8081)
#    下载 Memos 二进制后运行，或用你已有的实例

# 3. 配置后端连接，在 app/.env.local 写入 / Configure app/.env.local
#    MEMOS_BASE_URL=http://localhost:8081
#    MEMOS_PAT=<your Personal Access Token>

# 4. 启动前端 / Start the frontend
pnpm dev
```

打开 http://localhost:3000 即可。Open http://localhost:3000.

## 架构 / Architecture

前端 + 后端两段结构，前端通过 BFF 访问 Memos。
Frontend and backend are separate. The frontend reaches Memos through a BFF.

- **Memos** 提供存储和账号，运行在 8081 端口。笔记、附件、用户、分册都存这里。
- **Next.js 前端** 负责界面和交互。写操作经过自己的 API 路由做鉴权（登录会话 + 笔记归属校验），密钥只在服务端。
- **Looseleaf 组件** 提供纸张、贴纸、手绘批注等外观，源码 vendored 在仓库中。

- **Memos** stores notes, attachments, users and notebooks on port 8081.
- **Next.js** renders the UI. All writes go through its API routes with session and ownership checks; secrets stay server-side.
- **Looseleaf components** provide paper, stickers and hand-drawn annotations, vendored in this repo.

## 功能 / Features

- 笔记的新建、编辑、删除、归档 / Create, edit, delete and archive notes
- 分册管理，散页自动归类 / Notebooks, with loose notes grouped automatically
- 全文搜索、标签筛选、日期筛选 / Full-text search, tag filters and date filters
- Markdown：代码块、表格、列表、待办、引用、分隔线 / Markdown with code blocks, tables, lists, tasks, quotes and dividers
- 五种文字批注：高亮、圈注、下划线、删除线、涂鸦 / Five annotations: highlight, circle, underline, strikethrough, scribble
- 笔记内嵌对话（```chat）/ Inline chat blocks (```chat)
- 手绘画板，存进正文、导出图片 / Drawing board that saves images into the note
- 图片插入与粘贴、点击查看原图 / Image insert, paste and full-size view
- 笔记贴纸与多款中文手写字体 / Note stickers and multiple Chinese handwriting fonts
- 分享图生成 / Shareable image export
- 登录、注册、评论，游客只读 / Sign in, sign up, comments, read-only guests
- 深色模式、移动端适配、键盘快捷键 / Dark mode, mobile layout and keyboard shortcuts
