# Phase 8 FINDINGS —— 终审必改 + 用户反馈收口

日期:2026-11-30 · 分支:`feature/phase8` · worktree:`app-phase8`

## 做了什么

### 任务 1:⋯ 菜单裁切修复(阻断 bug,已复现)

- **根因**:`NoteMenu` 的下拉面板 `absolute` 定位在卡片内部,被纸面容器(`Paper` 的 `isolation: isolate` + overflow)裁掉,「删除」项被卡片下边缘截断不可见不可点。
- **修法**:下拉面板改用 `createPortal` 渲染到 `body`,`fixed` 定位;按触发按钮 `getBoundingClientRect()` 计算位置(右对齐、下方展开,视口边缘向上翻转)。确认框本来就是 fixed 不动;hover 显形逻辑不变。
- **顺手补**:归档视图的 ⋯ 菜单补上「移至分册」(用户「笔记管理不足」)—— 现在归档菜单 = 置顶/移至分册/取消归档/删除。
- **验收走真实鼠标路径**:CDP `Input.dispatchMouseEvent` 真实坐标点开菜单,断言 `body > [role=menu]` 存在、「删除」项 `getBoundingClientRect()` 完整在视口内,再真实坐标点「删除」弹出确认框。**13/13 全过**(不只用 DOM 查询)。

### 任务 2:编辑器改造 = 分屏实时预览 + overlay 遮蔽

- **写入 tab 默认左右分屏**:左 = textarea 源码,右 = 实时渲染预览(`NoteContent` 复用);输入 300ms 防抖刷新;`<1024px` 右栏 `hidden lg:block` 折叠为纯源码(移动可用)。
- **「预览」tab 改名「阅读」**:全宽阅读态。tab 语义 = 写入(分屏)/ 阅读(全宽)。
- **表格编辑痛点**:打完 3×3 骨架立刻在右栏看到成表(截图已含,验收断言预览面板里有渲染后的 table)。
- **overlay 遮蔽(终审 5/5 必改)**:textarea 上叠 mirror 层,`editorSegments()` 把源码按字符切成 `tag / highlight / circle / underline / strike / scribble / plain` 分片;开闭标签用纸面色渲染(视觉隐形),批注内容画 CSS 近似底色/线(高亮=黄底、下划线/圈注=底部手绘感线、删除线=删除样式);`pointer-events:none`,`translate(-scrollLeft, -scrollTop)` 同步滚动。
- **纸签定位替换 indexOf 近似**:`locateOccurrence(text, needle, fraction)` 按选区在渲染文本里的比例位置选最近出现(替换原「首个出现」)。写模式选区包裹仍是主路径。
- 原生撤销栈(`execCommand`)、选区映射、保存管线(400ms 防抖 + SAVED 圆章)全部不动。

### 任务 3:画板保存后插入正文

- `src/lib/canvas/actions.ts` 新增 `appendCanvasReference(noteId)`:取最新 `.canvas.png` 附件,若正文尚无引用(按附件 id 或相对路径判断)则末尾追加 `![画板](/file/attachments/<id>)`;`saveDrawing` 保存成功后调用(失败不阻断画板保存)。
- **渲染形态**:正文里的画板图走现有 `![...](...)` 管线 → **Polaroid(宝丽来)** 组件渲染(`render-extra.tsx` 的 `components.img`),与用户上传插图同一条视觉路径 —— 选它是因为画板导出的 PNG 是「纸上的物件」,宝丽来相框比裸图更贴合手绘语言,且复用既有管线零新增。
- **幂等**:已有引用不重复追加;详情页独立画板区与正文引用并存(v1 不去重联动)。
- 端到端验证(真实鼠标画一笔 → 保存 → API 断言正文含引用)4/4 过。

### 任务 4:上一页/下一页用 Looseleaf 组件重做

- `pager.tsx` 从「Icon 箭头 + 文字链」改成 `Paper`(`stock=index-card`)两张小索引卡,左右各一,`ll-tilt-1/ll-tilt-2` 轻微歪斜、`hover` 上移;文字仍是正文层系统字体栈,手绘感在纸本身。`adjacent.ts` 相邻逻辑与缺省留空行为完全不变。
- 验收:翻页区是 Paper 卡片(2 张)、保留上一篇/下一篇链接、含手绘箭头图标,4/4 过。

### 任务 5:编辑器工具栏手绘风格化

- 工具栏 14 键从裸 `<button>` 换成白名单 `Button` 组件(`variant=outline size=sm` + `seed` 每个键独立),外壳走手绘描边;14 键分组、零 HTML 交互、无选区置灰逻辑完全不变。
- 分屏布局下工具栏跨两面板顶部(单个工具行,`renderToolbar()` 复用)。

### 任务 6:📌 emoji → 手绘 SVG 图钉

- `note-menu.tsx` 自绘极简手绘图钉 SVG(钉头扁圆 + 钉针),颜色走 `currentColor` + `var(--ll-red)`(置顶)/ `var(--ll-pencil)`(未置顶);替换卡片 hover 图钉与详情页。交互(点击置顶/取消)与 `aria-label`/`aria-pressed` 不变。
- 验收断言:按钮内是 `svg` 而非 `📌` emoji。

### 任务 7:安全加固(qwen 核 schema 后的残余清单)

新增两个纯 Node 测试脚本(`scripts/verify-editor-annot.mjs`、`scripts/verify-sanitize.mjs`),配 `scripts/register-ts.mjs`(让 Node 直接 import 仓库 `.ts`,补 `@/` 别名与无扩展名相对 import 解析):

1. **data-annot 未知值**:`tokenizeAnnots` / `rehypeAnnotate` 只认五态,未知值不产出批注 span、不标 `dataAnnotKind`,渲染端降级纯文本 —— 测试固化 ✅
2. **`<!--ll:{json}-->` meta 坏 JSON 不崩页**:`decodeMeta` try/catch,坏 JSON 返回 `meta:{}` 且正文原样保留 —— 测试固化 ✅
3. **sanitize 往返**:五态 × 行首/嵌套/跨空行,断言标签存活(`dataAnnot` + `dataAnnotKind`)、内容不丢(哨兵字);`style`/`onclick` 剥离 —— 全部通过 ✅

### 任务 8:生产性能基线

`pnpm build && pnpm start`(生产模式,非 dev)后 CDP 实测(设备 1440×1000,DSF 2):

| 页面 | TTFB | DOMContentLoaded | load | LCP 候选 | 外域请求 |
|---|---|---|---|---|---|
| 首页 `/` | 9ms | 152.6ms | 157ms | ARTICLE 124272px² | 0 |
| 富渲染详情页 | 11.4ms | 185.9ms | 188.1ms | ARTICLE 419748px² | 0 |

- **运行期零外网依赖**:页面上无任何指向外部域的 `link/script/img`(字体 CDN 等)—— P2/P3 的 `next/font/google` 与 `KEVIN_SANS_CSS` 运行时注入在 Phase 6 前已去除,本轮复测确认。
- 数字是单次可信采样(非 Lighthouse,未做中位数),如实记录;TTFB 均为个位到十几毫秒(本地 Memos + 本地 Next),LCP 用视口内最大 ARTICLE 近似,非标准 Lighthouse LCP。

### 任务 9:已知限制归档

- **contains 跨标签搜索盲区**:搜索词横跨批注边界时服务端搜不到(Memos CEL 匹配源码字符串而非渲染文本)—— 架构限制不改方案,已写进 CLAUDE.md §6.1。
- **跨空行批注被 CommonMark type-7 截断**:`<span data-annot="highlight">A\n\nB</span>` 渲染后 `B` 掉出 span、笔迹不再覆盖 B(实测 hast 树确认)—— 如实记录为已知限制(CLAUDE.md §6.1),不改存储方案;编辑器 overlay tokenize 层对跨空行仍完整遮蔽。
- 既有遗留(分册数逐分册查询、补全弹层固定左下、搜索高亮只在列表层)仍保留(见 phase6 FINDINGS §遗留)。

## 截图清单(docs/phase8/shots/)

| 文件 | 内容 |
|---|---|
| 1-menu-full.png | ⋯ 菜单完整展开(真实鼠标路径),「删除」项红色可见、未被裁切 |
| 2-delete-confirm.png | 真实坐标点「删除」弹出的严肃确认框 |
| 3-editor-split.png | 分屏编辑器:左源码(含批注标签被遮蔽)+ 右实时预览(含表格成表) |
| 4-editor-read.png | 「阅读」tab 全宽阅读态 |
| 5-canvas-inserted.png | 画板保存后详情页(画板图已插入正文,宝丽来渲染) |
| 6-pager-card.png | 卡片式翻页(两张 Paper 索引卡 + 手绘箭头) |
| 7-pin-svg.png | 手绘图钉 SVG(时间线卡片 hover) |
| 8-overlay-shield.png | overlay 遮蔽效果:批注标签字符被纸色盖住,内容画 CSS 近似底色/线 |
| 9-editor-dark.png | 深色模式写模式(桌面深色、纸恒浅色) |

> 截图里的左下角黑底「N」圆形按钮是 Next.js dev 模式的开发徽标(`next dev` 才有),生产模式不出现 —— 不是产品 UI。

## 自验结果

| 验证 | 脚本 | 结果 |
|---|---|---|
| ⋯ 菜单完整展开 + 删除可点(真实鼠标路径) | verify-phase8.mjs | 5/5 |
| 手绘图钉 SVG(非 emoji) | verify-phase8.mjs | 1/1 |
| 编辑器分屏/overlay 遮蔽/表格实时预览/阅读 tab | verify-phase8.mjs | 7/7 |
| 归档视图 ⋯ 菜单含「移至分册」 | verify-archive-menu.mjs | 3/3 |
| 画板保存后插入正文(端到端) | verify-canvas-insert.mjs | 4/4 |
| 翻页是 Paper 卡片 | verify-pager.mjs | 4/4 |
| 编辑器批注 tokenize/分片/出现定位 | verify-editor-annot.mjs | 17/17 |
| sanitize 往返 + 未知 annot 值 + meta 坏 JSON | verify-sanitize.mjs | 23/23 |
| 生产性能基线(TTFB/LCP/外域请求) | verify-perf.mjs | 数字见 §任务 8 |
| `pnpm build` / `pnpm lint` | — | 通过,0 warning |

## 与任务书的偏差

1. **任务 5「工具栏放左侧面板顶部或跨两面板顶部」**:选了**跨两面板顶部**(单工具行在分屏之上,复用 `renderToolbar()` 一次),实现更干净、两面板共用同一组按钮,符合任务书「选实现干净的一种」。
2. **任务 8 Lighthouse**:任务书允许「Lighthouse CLI 或 CDP,一次可信数字即可」;用 CDP 实测(TTFB/DOMContentLoaded/load/LCP 候选),未装 Lighthouse(npx 临时跑允许,但 CDP 已够满足「一次可信数字」)。
3. **任务 3 画板图渲染形态**:选 Polaroid(宝丽来),理由已写 §任务 3。
4. **任务 7 测试工具**:仓库无测试框架(无 vitest/jest,package.json 无 test script),按「不装新依赖」约束用 Node 内置 `node --import` + 自写 `register-ts.mjs`(解析 `@/` 别名与无扩展名 import)跑 `.ts` 测试,固化安全断言。Node 26 原生 strip-types 不支持 TS parameter property(`client.ts` 的 `readonly code: number`),所以 sanitize 测试只 import 不依赖 `client.ts` 的 `schema.ts/annotate.ts/meta.ts`,画板端到端验证走浏览器(不 import server action 到 Node)。

## 遗留问题

1. **overlay 遮蔽只做 CSS 近似**,不是真实 Looseleaf 笔迹(写模式里笔迹会干扰光标定位,刻意只画底色/线)。预览/阅读态仍是真实笔迹,发现路径完整。
2. **分屏右栏在 `<1024px` 折叠为纯源码**,未做窄屏的「写入/阅读」切换提醒(依赖顶部 tab 已有语义,够用)。
3. **画板图在正文里是「快照」**,再次编辑画板保存会替换附件、追加新引用(v1 不去重联动,任务书明示「并存即可」)。
4. **任务 7 的跨空行截断**是 CommonMark 架构限制,已在 CLAUDE.md §6.1 记录,不改存储方案。

STATUS: DONE
