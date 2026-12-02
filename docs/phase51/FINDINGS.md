# Phase 51 —— 正文标题悬停 / 两栏不跟随滚动 / 全贴纸目录 / 首页滚动条 / boil 涂鸦 / 画板大图

日期:2026-12-02
范围:五项首页与详情页的交互要求 + 画板保存 React #441 的传输层改造。

---

## 1. 正文 H2/H3 的官方 Looseleaf 悬停效果

**做法**:照搬上游官方文档站 `src/docs/kit/Section.tsx` 的 `AnchorHeading` 形态 ——
标题文字挂在一个指向自身 id 的锚点上,hover 时出马克笔色下划线
(`decoration-marker decoration-2 underline-offset-4 hover:underline`),
末尾的链图标由 `opacity-0` 淡入到 60%(`group-hover/heading` /
`group-focus-within/heading`,键盘聚焦同样可见)。

**为什么只借形态、不借字形**:官方标题是拉丁手写体(`font-script`),中文会 fallback
到系统字体,造成"手写标题 + 宋体正文"的割裂(风格宪法 §3.1)。字体与配色仍由
`note.css` 的正文层规则决定。

**改动**:
- `src/components/annotation/note-content.tsx` —— `HeadingWithId` 输出官方锚点 + 官方 `Icon`。
- `src/app/note/note.css` —— 删掉上一轮手搓的 `.ll-heading-hover`;新增一条
  `.ll-note-prose :is(h2, h3) > a.ll-heading-anchor` 的覆盖规则:
  正文层的通栏链接规则(`.ll-note-prose a`)会让标题锚点**恒有下划线**,
  与官方"默认无下划线、hover 才出"冲突,必须显式排除。

**一个必须处理的坑**:正文内联 `#标签` 会被 `rehypeHashtags` 变成 `<a>`。
若再把整段标题包进 `<a>`,就成了嵌套 `<a>` —— 非法 HTML,浏览器解析时会拆开外层链接,
SSR 的 DOM 与 React 期望的树不一致 → hydration mismatch。
所以标题里已有链接时(`hasLinkChild`),只把末尾的链图标单独挂一层锚点。

**实测**:悬停时链图标 opacity 0 → 0.6,`text-decoration-line: underline`,
`text-decoration-color: rgb(223, 107, 60)`(= `--ll-marker`);键盘聚焦时同样 0.6。
截图 `docs/phase51/shots/note-h2-hover.png`。

---

## 2. 两栏都不跟随滚动

左纸签栏(Phase 45 引入的 `sticky top-14`)与右统计栏(Phase 42 的 `sticky top-14`)
都去掉 sticky,两栏随页面一起滚走 —— 页面不再有第二套"贴在屏幕上"的常驻导航。

**实测**:页面滚动 403px,左栏与右栏各上移 403px(位移与滚动量一致);
两栏祖先链上再无 `position: sticky`。

---

## 3. 笔记贴纸选择器接入完整 Looseleaf 官方贴纸目录

- 目录从 12 个语义状态扩到**官方 96 枚**(95 枚可选 + 1 个「无贴纸」)。
- 存储从 `meta.sticker`(语义状态)改成 `meta.stickerName`(官方贴纸名);
  两个字段不同时生效,`stickerForMeta` 里 `stickerName` 优先。
- BFF 的 meta 分支改成**字段所有权**语义:传了才改、传空串 = 清除、没传的字段原样保留
  (所以客户端只发要改的两个字段,`pinned` 等不会被抹掉)。
- 7 个官方分类的中文名(状态与指针 / 太空与天气 / 食物与饮品 / 办公与桌面 /
  自然与动物 / 表情与庆祝 / 徽章与印章);分类条上的 "All" 是官方组件自带的英文,没动。
- 「无贴纸」沿用上线前的约定:借剪刀(剪掉 = 移除)作视觉符号,用自定义 tag
  (`ll-none`)与真正的剪刀区分 —— 代价是剪刀这一枚不再单独可选(95/96 可选)。

**实测**:picker 打开 96 项(约 1.2s),搜索 "sun shades" 命中 2 项,选中后
`meta.stickerName = "sun-shades"` 落库、刷新后仍渲染同一枚贴纸;选「无贴纸」后 meta 清空。
截图 `docs/phase51/shots/sticker-picker.png` / `sticker-applied.png`。

---

## 4. 首页滚动条

首页是"文档滚动"的一页到底,用户看到的是浏览器原生那条 1px 细滚动条。
官方那支"铅笔滚动标记"是 `ScrollArea` 的组件内部件(嵌套滚动容器才画得出),
首页没有嵌套滚动容器 —— 所以走需求允许的另一条路:**隐藏**。

```css
html:has(.ll-timeline-desk) { scrollbar-width: none; }
html:has(.ll-timeline-desk)::-webkit-scrollbar { width: 0; height: 0; }
```

只隐藏视觉,不动滚动能力:滚轮 / 触控板 / 触摸 / 键盘(方向键、Space、PageUp/PageDown、
Home/End)/ 焦点滚动 / 锚点跳转全部照常。作用域限定首页(`html:has(...)`),
详情页与编辑器仍是原生细条。

**实测**:首页 `scrollbar-width: none`、`innerWidth - clientWidth = 0`(滚动条盒子真的没了);
滚轮一格 → `scrollY` +400;详情页 `scrollbar-width: thin`(没被波及)。

---

## 5. 首页的克制 boil 涂鸦(2 处)

官方 `Boil` 组件(已 vendor:`src/components/ui/boil.tsx` + `src/lib/ink/recipes/boil-ink.ts`)
让画好的线条像手绘动画那样轻微抖动;官方 `Doodle` 提供图形。
两处都在首页的**空白处**:纸签栏下方一枚小叶(32px)、统计卡下方一枚小星(30px)。

- `<1280px` 不渲染(窄屏桌面留白不足,涂鸦会压到正文);
- `strength={0.7}` 压低抖动幅度;
- 官方组件自带全部节制:reduced-motion(系统设置 / `data-motion="reduced"`)→ 静止第一帧
  且不跑定时器;滚出视口 / 标签页隐藏 → 停帧;只动线条,不动布局、不动内容、不抢焦点。

**实测**:1440 宽下 2 处、`data-state="boiling"`;1200 宽下宽高均为 0(已隐藏);
`prefers-reduced-motion: reduce` 下 `data-state="still"`。
截图 `docs/phase51/shots/home-1440-boil.png`。

---

## 6. 画板保存 React #441 —— 大图传输改走同源 Route Handler

**根因**(已实测确认):Next 16 的 RSC 序列化对"超长 base64 单参数"抛
`Maximum array nesting exceeded`。`serverActions.bodySizeLimit` 调多大都救不了 ——
那是请求体上限,不是序列化上限。

**改法**:
- 新增 `POST/GET/DELETE /api/canvas/<uid>`(同源 Route Handler,multipart 传原始字节);
- 服务端逻辑抽到 `src/lib/canvas/persist.ts`(不是 Server Action 模块);
- 删掉 `src/lib/canvas/actions.ts`(`saveDrawing` / `loadDrawing` / `deleteDrawing` 全走 Route Handler);
- **同一个根因的另一条路径一起改**:编辑器插图 `uploadNoteImage` 也从 Server Action
  改成 `POST /api/memos/<uid>/image`(原来也是 base64 单参数);
- 写闸门抽到 `src/lib/memos/writer.ts`,画板与插图共用同一套鉴权
  (会话 → 用户 JWT → 笔记作者或 Memos 侧 ADMIN;角色以 `GET /api/auth/me` 为准,
  不信 cookie 里的 role)。**没有放宽任何一条**。
- `next.config.ts` 里的 `serverActions.bodySizeLimit` 随之失去用途 —— 已经没有
  Server Action 承载大图了,留着只会扩大所有 Server Action 的入口面积,已删除。

**读回也换了**:原来 `loadDrawing` 把整张 PNG 编成 data URL 当 Server Action 的返回值传回浏览器
(同样超长,同样会炸)。现在 `GET /api/canvas/<uid>` 直接返回 PNG 字节。

**实测**(真实浏览器:登录页登录 → 编辑器 → 画板 → 画 40 笔 → 存到笔记):
- 网络面板确认走的是 `POST /api/canvas/<id>`(multipart),不是 Server Action;
- 控制台 0 条 error / 0 条 `Maximum array nesting`;
- 落库附件 **4.89 MiB**(第一次 140 笔的画板 6.93 MiB),远超 1MiB;
- 正文自动插入 `![画板](/file/attachments/<id>)`;
- 重新打开画板能读回场景(`GET` 原始字节 → `readScenePng`)。
截图 `docs/phase51/shots/canvas-drawn.png` / `canvas-reopened.png`。

编辑器插图同样实测:浏览器里现造一张 6.43 MiB 的 PNG → `POST /api/memos/<id>/image`
→ 正文出现引用、附件 6.43 MiB、详情页渲染出图片。
截图 `docs/phase51/shots/image-uploaded.png`。

---

## 验收脚本

| 脚本 | 覆盖 | 结果 |
|---|---|---|
| `scripts/phase51-setup.mjs` | 建临时账号 + 带 H2/H3 的测试笔记 | — |
| `scripts/verify-phase51.mjs` | 首页滚动条 / 两栏不跟随滚动 / boil / H2·H3 悬停 | 17/17 |
| `scripts/verify-phase51-sticker.mjs` | 全目录 picker / 持久化 / 移除 / 权限红线 | 11/11 |
| `scripts/verify-phase51-canvas.mjs` | 画板大图端到端(登录 → 画 → 存 → 读回) | 10/10 |
| `scripts/verify-phase51-image.mjs` | 编辑器插图大图端到端 | 6/6 |
| `scripts/phase51-cleanup.mjs` | 删掉临时笔记与临时账号 | — |

全部对着**生产构建**(`next build` + `next start`)跑过一遍,结果一致。
