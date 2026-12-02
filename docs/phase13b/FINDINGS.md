# Phase 13b FINDINGS —— 渲染与排版修复(用户实测 4 条)

日期:2026-12-01 · 分支:`feature/p13b` · worktree:`app-p13b` · dev server:3014(未合并)

四项全部完成。`node scripts/verify-phase13b.mjs` **20/20 断言通过**(真实 CDP 键鼠路径,
含控制台 0 error / 0 hydration 警告),`pnpm build` 通过,`pnpm lint` 0 error
(仅 scripts/ 里 3 条既有 warning,均非本域文件)。

权威参照:`.tmp-ll-docs/Pager.tsx`(官方 kit Pager 源码)+ vendored `src/components/ui/*`。

## B1 图片铺满正文列 + 点击大图预览

| 项 | 改前 | 改后 |
|---|---|---|
| 宝丽来宽度 | 组件默认 `w-64`(256px),列宽 688px 下图片只占一小条 | `w-full`(tailwind-merge 吃掉默认宽),与正文列等宽 |
| 照片比例 | 照片窗 `aspect-square` + `object-cover` —— 横版画板快照被裁成方形 | inline `aspect-ratio:auto` 覆盖,照片按**原比例**展示(横版/竖版都不裁) |
| 点击放大 | 无 | `ImageLightbox`(新组件):点击 → 全屏遮罩放大,Esc / 点遮罩 / 关闭钮退出 |

实现要点(`render-extra.tsx` + 新 `image-lightbox.tsx`):

- **组件零改动**:宽度与比例都在映射层用 className / inline style 覆盖,`src/components/ui/polaroid.tsx` 未动(vendor 纪律)。
- **触发器是 `role="button"` 的 span,不是 `<button>`**:图片可能被 Markdown 链接包着
  (`[![alt](src)](href)`),button 嵌进 `<a>` 是非法嵌套,SSR 会告警;span 无此问题。
- **lightbox 只在 open 后 createPortal**(open 只能由客户端交互置真),SSR 输出与首帧一致,
  无 hydration 风险;打开锁 body 滚动、焦点落到关闭钮、Esc/关闭后焦点还给触发器。
- 遮罩 z 用 token `--ll-z-overlay`(toast 之下、drawer 之上),颜色全走 token(`bg-ink/85`、`bg-paper`),
  无硬编码色值(§3.2-6)。
- **遮罩内 img 改为 `w-full max-w-[min(92vw,60rem)] max-h-[85vh] object-contain`**:
  正文列把小图也拉伸到列宽,lightbox 若按自然尺寸显示,小图(本实例 Phase 10b 的测试附件
  就是一张 1×1 像素图)点开反而「缩水」。现在预览至少撑到与正文同档起步,大图按视口封顶,比例不失真。
- 快速路径:非法地址(http:/javascript:)的降级渲染不变。

实测(1440):宝丽来宽 688 = 正文列宽;正方形图与 912×291 画板快照都按原比例铺满列宽;
lightbox 打开后 z=1000、焦点在关闭钮、body overflow hidden、Esc 关闭并解锁滚动。
截图:`shots/b1-polaroid-fill.png`(横版+竖版铺满)、`shots/b1-lightbox-open.png`(打开态)、
`shots/b1-polaroid-fill-canvas.png`(画板快照原比例)。

## B2 上一页/下一页对齐官网 Related 链接式

p9b 的两张 Paper 索引卡整体撤掉,对齐官方 `kit/Pager.tsx` 形态:
**虚线 Separator + 左右两条「手绘箭头 + 标签 + 键帽 + 标题」文字链接**,回归轻量。

与官方逐项对照后的**刻意差异**(均有依据):

| 项 | 官方 | 本项目 | 理由 |
|---|---|---|---|
| 标题字体 | `font-script text-2xl` | 系统中文栈 `text-xl font-bold text-ink-you` | font-script 是拉丁手写体,中文 fallback 割裂(§3.1);ink-you 与官方标题色一致 |
| 箭头 | `Arrow` 组件 tone=blue(未 vendor) | 白名单 `Icon`(ink 引擎手绘箭头),currentColor 跟随 `text-ink-you` | 同一笔迹体系;Arrow 不在白名单,不新增 vendor |
| 键帽 | `[` / `]` | **J / L(任务书指定)**,`chrome/kbd` 统一出口 | 键帽文字是拉丁,按蓝图保留手写体 |
| hover | `hover:ll-swipe` | 同官方(黄扫 + 箭头 ±translate-x-1) | 照搬 |

**J/L 键盘翻页真实生效**(官方 usePagerKeys 同款守卫:输入框/combobox/对话框打开时不抢键);
J=上一篇、L=下一篇(键盘 J 在 L 左,与左右方向对应)。实测真实按键导航到 `aria-keyshortcuts`
声明的那条链接,双向通过。lightbox 打开时 `[role="dialog"]` 存在,J/L 自动失效(同一守卫)。

`adjacent.ts` 的相邻逻辑(倒序取前后条、缺省留空)完全未动。
截图:`shots/b2-pager-official.png`(hover 态:黄扫 + 蓝箭头 + J/L 键帽)。

## B3 每页 20 → 10 条

`WORKSPACE_PAGE_SIZE = 10`(`workspace.ts`)。自造 pageToken 的 limit/offset、
「多拉一条探 hasNext」的逻辑全部按常量推导,自动生效;`list-pagination.tsx` 无改动
(其注释仍写「每页 20 条」,不在本域所有权内,未改)。

自检(verify-phase13b):首页一页恰好 10 条(排除置顶「写一张」卡)、分页条出现、
`?page=2` 正常(10 条,越界安全)、搜索 `?q=渲染&page=1` 组合正常(服务端过滤,≤10 条)。
截图:`shots/b3-page-size-10.png`。

## B4 H1 干净单色:去红蓝重影、去标题横线

| 项 | 改前 | 改后 |
|---|---|---|
| H1 色 | `ll-riso` 橙影叠在 `--ll-ink-you` 蓝字上 → 用户读作「蓝红字」 | 去掉 `ll-riso`,单色 ink-you(官方 level2 色) |
| 标题下横线 | `Separator variant="pencil"` 横线(官方一级标题不压线) | 删除(连同 import) |
| 马克笔垫底 | `ll-marker-pad` 70% 黄垫底 | **保留但压淡到 38%** —— 任务书「或只保留极淡 marker 垫底」的选项 |

取舍说明:官方 H1 是「干净单色手写体」,最贴近的形态是单色字;但中文标题没有手写字体可用,
§3.1 的出路是装饰,故保留一层很淡的黄垫底作为标题仅剩的手绘感,不再与官方形态打架
(红橙重影与横线这两条用户明确点名的都去掉了)。若用户仍嫌垫底多余,删掉
`page.tsx` H1 上的 `ll-marker-pad` 一词即可。H2/H3 层级(level3/4)未动。

截图:`shots/before/b4-title.png`(改前:蓝红重影 + 横线)→ `shots/after-b4-title.png`(改后)。

## 验证数据

`node scripts/verify-phase13b.mjs` —— **20/20**:

- B1 ×10:等宽 / 原比例 / 触发器 / portal+放大 / z=1000 / 锁滚动 / 焦点 / 说明文案 / Esc 解锁
- B2 ×6:无 Paper 卡 / prev+next 链接 / J/L 键帽 / 双箭头 / 按 L 跳下一篇 / 按 J 跳上一篇
- B3 ×4:10 条/页 / 分页条 / 第 2 页越界安全 / 搜索×分页组合
- 控制台 0 error(过滤既有的 `Date.now()` PPR 项)/ 0 hydration 警告

注意:本实例「普通插图」测试附件本身是 1×1 像素 PNG(Phase 10b 造的),
照片比例断言在这张图上是平凡的(1:1);横版比例用画板快照(912×291)肉眼复核
(`shots/b1-polaroid-fill-canvas.png`)。

## 偏差与观察

1. **J 的方向**:任务书写「L/J」未指明对应关系;取 J=上一篇、L=下一篇(QWERTY 上 J 在 L 左,
   与「左=上一篇」对应)。已在 `aria-keyshortcuts` 上如实表达,改回仅 pager.tsx 一处。
2. **旧脚本 `scripts/verify-pager.mjs`(phase8)按设计失效**:它断言「翻页是 Paper 卡片」,
   本任务书明确推翻该形态。保留未改(历史脚本),由 `verify-phase13b.mjs` 取代。
3. **`/note/sample` 样张页仍带 `ll-riso` H1**(`sample/page.tsx`,不在本域所有权内)。
   若 B4 的「去重影」要覆盖样张页,需 p13a/主控裁决后改一处 class。
4. **`src/app/api/memos/route.ts` 里另有一个局部 `WORKSPACE_PAGE_SIZE = 20`**(BFF 旧契约,
   首页不走它);不在所有权清单内未动,如需统一另行处理。
5. **既有限制(非本域,未修)**:dev 冷启动的 `Date.now()` unstable value 警告仍在(p9a/p9b 记录);
   verify 脚本已过滤,其余 0 error。

## 文件所有权自查

只改了任务书允许的 5 个文件:`src/components/annotation/render-extra.tsx`、
新增 `src/components/annotation/image-lightbox.tsx`(任务书明示允许「及新 lightbox 组件」)、
`src/components/note/pager.tsx`、`src/lib/memos/workspace.ts`、
`src/app/note/[uid]/page.tsx`、`src/app/note/note.css`。
新增验证/截图脚本 `scripts/verify-phase13b.mjs`、`scripts/shot-phase13b.mjs` 与本文档、截图。
vendored `src/components/ui/**` 与 `src/lib/ink/**` 零改动。

## 验收清单

- [x] 分支 `feature/p13b`,分阶段 commit,未合并
- [x] `pnpm build` 通过、`pnpm lint` 0 error
- [x] 截图 `docs/phase13b/shots/`:图片铺满 + lightbox、新 pager(官网式)、10 条/页、干净 H1(含 before/after)
- [x] 20/20 断言通过(含控制台 0 error)
- [x] dev server 3014

STATUS: DONE
