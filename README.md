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

## 服务器部署 / Server deployment

### 1. 部署 Memos / Deploy Memos

下载 Memos 二进制，放到一个固定目录，例如 `/opt/memos`。
Download the Memos binary into a fixed directory, for example `/opt/memos`.

```bash
mkdir -p /opt/memos/data
cd /opt/memos
# 下载对应系统的 release，解压得到 memos 二进制
nohup ./memos --port 8081 --data /opt/memos/data > memos.log 2>&1 &
```

Windows 用 `memos.exe --port 8081 --data <数据目录>`，命令参数相同。
On Windows use `memos.exe --port 8081 --data <data-dir>` with the same flags.

数据全部在 `--data` 指定的目录里。Do not put this directory inside the web app.
All data lives in the `--data` directory. Keep it outside the web app directory.

### 2. 部署前端 / Deploy the frontend

用 Node 直接运行，或构建 Docker 镜像。Run with Node, or build a Docker image.

**Node 方式 / Node:**

```bash
cd app
pnpm install
pnpm build
pnpm start            # 默认 3000 / default 3000
pnpm start -p 8080    # 指定端口 / custom port
```

**Docker 方式 / Docker:**

```bash
cd app
docker build -t looseleaf-notes:v1.0 .

# Memos 在同一台机器：容器用 host.docker.internal 访问宿主机
# Memos on the same host: the container reaches it via host.docker.internal
docker run -d --name looseleaf-notes -p 3000:3000 \
  --add-host=host.docker.internal:host-gateway \
  -e MEMOS_BASE_URL=http://host.docker.internal:8081 \
  -e MEMOS_PAT='<your Personal Access Token>' \
  looseleaf-notes:v1.0
```

如果 Memos 在另一台机器，把 `MEMOS_BASE_URL` 改成它的实际地址。
If Memos runs on another machine, set `MEMOS_BASE_URL` to its real address.

用 systemd、pm2 或 Docker 常驻运行。`pnpm start` 默认监听 3000 端口。
Keep the process running with systemd, pm2 or Docker. `pnpm start` listens on port 3000 by default.

### 3. 配置 / Configuration

在 `app/.env.local` 设置两个变量。Set two variables in `app/.env.local`:

```
MEMOS_BASE_URL=http://127.0.0.1:8081
MEMOS_PAT=<Memos 后台生成的 Personal Access Token>
```

- `MEMOS_BASE_URL`：前端服务器访问 Memos 的地址。同一台机器用 `127.0.0.1`，不同机器写 Memos 服务器的实际地址。
- `MEMOS_PAT`：在 Memos 网页端「设置 → 个人访问令牌」生成。它只在服务端读取，不要写进前端代码或提交到 git。
- 改完配置后重新执行 `pnpm build` 并重启前端进程。

`MEMOS_BASE_URL`: where the frontend server reaches Memos. Use `127.0.0.1` on the same machine; use the real host otherwise.
`MEMOS_PAT`: create it in Memos under Settings → Personal Access Tokens. It is read server-side only. Never commit it. Rebuild and restart the frontend after changing either value.

上传上限为 16MB，代码在 `src/app/api/canvas/[uid]/route.ts` 和 `src/app/api/memos/[uid]/image/route.ts` 的 `MAX_BYTES`，按需修改后重新构建。
The 16MB upload limit is `MAX_BYTES` in the two API route files above. Change it there and rebuild if needed.

### 4. 备份 / Backup

停掉或暂停 Memos 后，打包 `--data` 目录。SQLite 数据库和附件都在里面。
Stop or pause Memos, then archive the `--data` directory. It contains the SQLite database and all attachments.

```bash
tar czf memos-backup-$(date +%F).tar.gz -C /opt/memos data
```

恢复时先停 Memos，解包回同一目录，再启动。
To restore, stop Memos, unpack the archive to the same path, then start it again.

前端没有独立数据，代码从 git 拉取即可，不必单独备份。
The frontend has no separate data. Deploy it from git; no separate backup is needed.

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
- 笔记贴纸与可切换中文字体（霞鹜文楷／思源黑体／思源宋体／得意黑／系统字体）/ Note stickers and switchable Chinese fonts (LXGW WenKai, Noto Sans SC, Noto Serif SC, Smiley Sans, system)
- 分享图生成 / Shareable image export
- 登录、注册、评论，游客只读 / Sign in, sign up, comments, read-only guests
- 深色模式、移动端适配、键盘快捷键 / Dark mode, mobile layout and keyboard shortcuts
