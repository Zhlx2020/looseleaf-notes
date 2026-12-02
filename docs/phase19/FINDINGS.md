# Phase 19 首页增强 —— FINDINGS

日期:2026-12-01。分支:`feature/p19`。开发服务:`http://localhost:3024`(不合并)。

任务:时间线卡片纸形制混排 + 桌面角落杂物(回形针 / 咖啡渍)+ 空态 mascot 复查。

---

## 1. 卡片纸形制混排(70 / 20 / 10,seed 决定)

### 实现

`src/components/timeline-card.tsx` 从固定 `IndexCard` 改为 `Paper` + 三套纸形制:

| 变体 | 比例 | Paper 形制 | 视觉 |
|---|---|---|---|
| `index` | 70% | `stock="index-card" rules="index"` | 索引卡:顶部红线 + 蓝色横线 |
| `scrap` | 20% | `stock="slip" rules="none" edge={{top:'torn',bottom:'torn'}}` | 双端撕边纸条 + 左上角回形针 |
| `pad` | 10% | `stock="pad" rules="pad"` | 订单本:顶部撕边 + 蓝色横线 |

- **卡内排版完全不变**:标题、摘要、时间、标签、图钉 / ⋯ 菜单、`Now` 动作位置都没动,
  只换外层纸的 stock / edge / rules。回形针用 `Fastener kind="clip"` 放在卡外左上角,
  避开右上角的置顶 / 菜单按钮。
- **seed 用 memo id**:`card-${note.id}` 同时喂给 `Paper.seed` 与回形针;
  同一张卡刷新 / 翻页 / 重新排序后纸形与撕边形状不变。
- 组件上加了 `data-card-variant` / `data-stock` / `data-edge`,便于验收与后续排查。

### 稳定桶:FNV-1a 取高位

`cardVariant(id)` 是纯函数(FNV-1a → 桶位),服务端与客户端结果一致,不会 hydration mismatch。

实测发现 **FNV-1a 的低位分布不够均匀**:最初用 `(h >>> 0) % 100`,当前 38 条笔记里
27 index / 11 scrap / **0 pad**(0 张订单本 → 该形制在真实数据里不可见)。
改为取高位 `(h >>> 16) % 100` 后:25 / 9 / 4(≈66 / 24 / 10),三种形制都能出现。
这是 FNV 的已知性质(低位混合弱),不是为这批 id 特调;随机 22 位 base62 id 上两种取法都接近比例。

### 验证(CDP 实测)

- 首屏 10 张卡:6 index / 3 scrap / 1 pad;
- 连续两次重新加载,同一 href → 同一变体,`same: true`(10/10 一致);
- 三条形制的 `data-stock` / `data-edge` 分别为
  `index-card|cut`、`slip|torn`、`pad|torn`;
- 浏览器 console error 0,hydration / mismatch 0。

### 一处顺带修复:PPR 预渲染触碰 `Date.now()`

首页在 dev 冷启动 / HMR 后会间歇报
`Route "/": Next.js encountered the unstable value Date.now() while prerendering`。
`loadWorkspaceNotes` 里虽然有 `await connection()`,但页面外壳预渲染仍会走到列表。
在 `WorkspaceBody` 顶部显式 `await connection()`(列表本来就依赖相对时间与 Memos 实时数据),
冷启动与两次连续导航复测 console error 均为 0。

---

## 2. 桌面物件(回形针 + 咖啡渍)

### 实现

新增 `src/components/desk-objects.tsx` —— 官方 `DeskObjects`(`["clips","coffee"]`)的等价实现:

- `aria-hidden="true"`、`pointer-events-none`、`fixed inset-0`、`overflow-hidden`;
- 一枚回形针(`clip`,`tone="steel"`,右侧顶栏下方)+ 一处咖啡渍(`coffeeRing`,`radius=64`,右下角);
- 笔迹全部走 `src/lib/ink/paper/props` 与 `--ll-*` token,不硬编码颜色;
- 数量:每屏 2 件(一枚回形针 + 一处咖啡渍);
- `max-sm:hidden`:375 窄屏不出现;`calm:hidden`;forced-colors / print 沿用 globals.css 既有规则。

位置用 `fixed` 而不是 `absolute`:时间线比一屏长,absolute 的「右下角」会落到整页底部,
首屏看不到;固定在视口角落才符合「桌上的东西」的隐喻。物件在 `main` 的 `isolate` 栈内、
`z-(--ll-z-sheet)`(=-1),压在主内容之下、桌面背景之上。

### 与既有 `DeskClip` 的冲突

`layout.tsx` 里已有一枚 S6 时期的单件回形针(`body > svg[data-slot="desk-objects"]`,
固定在右下角)。新层再放一枚回形针会出现 **两枚回形针 + 咖啡渍 = 3 件**,
且旧回形针正好压在咖啡渍上。

处理(layout.tsx 不在本次文件所有权内,没动它):

```css
/* globals.css */
body > svg[data-slot="desk-objects"] { display: none; }
```

只隐掉旧的单件,由新层完整呈现「一枚回形针 + 一处咖啡渍」。

### 验证(CDP 实测)

| 视口 | 物件层 display | 物件 |
|---|---|---|
| 1440 浅色 | block | clip(31×64 @ 右上)+ coffee(141×141 @ 右下) |
| 1440 深色 | block | 同上;桌面 `rgb(42,39,35)`,纸仍浅色 |
| 375 | **none** | 两件均 0×0 |

- 旧 `DeskClip` 实测 `display: none`;DOM 中只剩新层的 2 件;
- `aria-hidden="true"`、`pointer-events: none`、`position: fixed`、`z-index: -1` 实测一致。

---

## 3. 空态 mascot 复查

进入空分册「手绘笔记」`/?view=f008a07c-…` 实测:

- `Empty` 内 `EmptyMedia pose="think" size={112}` 正常渲染(102×112),与标题 / 描述 / 按钮无重叠;
- 空态纸宽 560px,垂直居中,光标仍在闪;**无需微调**。

---

## 4. 构建与运行

- `pnpm lint`:0 error(仅仓库原有 3 条 scripts warning)。
- `pnpm build`:通过(TypeScript 通过,11 个路由生成正常)。
- 截图页浏览器 console error **0**,hydration / mismatch 警告 **0**。
- 未创建 / 删除任何笔记;截图读取的是当前真实时间线(期间其他会话新增的笔记也在内)。
- 开发服务按任务书跑在 `http://localhost:3024`。

### 截图(`docs/phase19/shots/`)

- `1-mixed-cards.png` —— 混排卡片流:索引卡 / 撕边纸条(带回形针)/ 订单本同屏;
  右上角回形针、右下角咖啡渍。
- `2-desk-objects.png` —— 右侧 380px 竖向切片:顶部回形针、底部咖啡渍。
- `3-375-no-objects.png` —— 375 视口,桌面物件不出现。
- `4-dark.png` —— 深色桌面(纸仍浅色),混排形制与桌面物件保留。

---

## 5. 文件范围

改动:
- `src/components/timeline-card.tsx` —— 三套 Paper 纸形制 + seed 桶 + scrap 回形针。
- `src/app/page.tsx` —— 挂载 `DeskObjects`;`main` 加 `isolate`;`WorkspaceBody` 显式 `connection()`。
- `src/app/globals.css` —— 隐掉 layout 旧单件回形针(仅 `body > svg[data-slot="desk-objects"]` 一条)。
- `src/components/desk-objects.tsx` —— 新增桌面物件层。
- `scripts/shot-phase19.mjs` —— 交付截图 / 量测脚本。

未改:editor、render-extra、note 页、shelf-sidebar、layout、CLAUDE.md、vendored `ui` / `ink`。

STATUS: DONE
