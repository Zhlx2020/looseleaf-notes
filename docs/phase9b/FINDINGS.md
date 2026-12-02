# Phase 9b FINDINGS —— 列表侧栏与品牌域

日期:2026-12-01 · 分支:`feature/p9b` · worktree:`app-p9b` · dev:3006(未合并)

## 做了什么(七项,全部落地)

### B1 触屏可达性(功能红线,最优先)

- **根因**:卡片上的图钉/⋯ 是 `opacity-0 group-hover/card:opacity-100`,触屏没有 hover,手机上完全无法置顶/移分册/删除。
- **改法**(`note-menu.tsx` + `timeline-card.tsx`):
  - 默认常驻 `opacity-45`(铅笔灰),卡片 hover / `focus-within` / 菜单展开时提满到 1。触控目标 `size-11`(44×44)。
  - 动作改常驻后不能再像 hover 显形时那样浮在标题上:标题与动作同一 flex 行(宽卡),窄卡(`max-sm`)动作独占一行放在标题上方——375 视口下两栏布局里的卡只有 ~140px 宽,标题旁放不下两个 44px 的触控盒。
  - 负外边距把 44px 的触控盒推进卡片留白里,视觉位置不变、行高不变。
- **侧栏分册签 ⋯ 同一处理**(`shelf-sidebar.tsx`):常驻 45%、44px,给笔记数让位(`pe-12`)。重命名/删除分册在手机上同样不可达,属同一缺陷。
- **⋯ 字形**:字体省略号在 45% 透明度下几乎看不见,卡片与分册签上的 ⋯ 换成白名单 `Icon name="ellipsis"`(与官方 pagination 省略号同款),与旁边的图钉同一套笔迹。**详情页 compact ⋯ 保持字体省略号 + 28px,未改**(任务书明示不动)。

**顺带修两处层叠 bug**(触屏上没有 Esc 可退,这两处会直接卡住用户;桌面也复现):

1. **删除确认框被后面的卡片盖住**:确认框原来内联渲染在卡片这个 stacking context(`isolate`)里,排在后面的卡片会整张画在它的遮罩与面板之上(`elementFromPoint` 探后面的卡片位置命中的是 `H2`/`ARTICLE`,不是遮罩)。卡片 hover 位移(`translate`)的 120ms 过渡期间,它还会被卡片当成包含块,先缩进卡片再弹回视口。改为与下拉菜单一样 `createPortal` 到 `body`。
2. **分册签的重命名/删除下拉被下面几张签盖住**:下拉是签内 `absolute`,每张签各自是 stacking context。「重命名」项 `elementFromPoint` 命中的是下一张签「散页」。改为展开时把这张签抬到兄弟签之上(`z-20`)。

### B2 固定件收敛(官方 PageSheet 佐证:单面单胶带)

- 首页横幅那截胶带去掉(与纸签栏固定件同屏重复,3/5 席点名)。
- 纸签栏顶部胶带换 **Fastener 长尾夹** `<Fastener kind="binder-clip" size={38} seed>`(官方文档站侧栏同款,官方手法 #3)。换不加,固定件总数不增。
- 位置调过三轮:夹口压住签顶边缘 ~10px(正好在上内边距里,不压字),手柄探出签外。签间距 4px → 16px、侧栏顶部留 32px 给第一张签的手柄。

### B3 ll-swipe 侧栏签 hover

- 未选中的签 hover 时马克笔横扫(`hover:ll-swipe`,globals.css 已有的 `@utility`)。
- **选中态保持外抽 + 微旋不变**(两范式并存的会议裁决)——所以只给未选中的签加 hover。

### B4 详情页 H1 马克笔垫底

- `.ll-note-title.ll-marker-pad`(note.css):低透明马克笔横扫垫底,黄底 + 橙 riso 影 + 黑字。
- **选 ll-swipe 的黄(`--ll-hi-select`)而不是任务书另一个选项 `bg-marker/55` 的橙**:标题本身已套 `ll-riso` 的橙色套印偏移,橙上叠橙会糊成一片;黄底才是纸上真实的高亮笔层次。
- **不直接套 `ll-swipe` utility**:它会连 `color` 一起改成 `--ll-selection-text`,而标题文字色属正文层(`--ll-ink`),不该被横扫改写。只取它的底色与不规则圆角。
- 横扫不吃字形,垫中文标题合法(qwen 论证)。

### B5 TOC / 锚点 hover marker 线

- 未激活的 TOC 链接 hover:`decoration-marker decoration-2 underline-offset-4`。实测 computed:`text-decoration-color: rgb(223,107,60)`(= `--ll-marker`)、`2px`、offset `4px`。
- 当前所在章节(IntersectionObserver 高亮的 active 项)不加 hover 线——它已经 `font-semibold text-ink`。

### B6 text-ink-you

- 卡片标题 hover 色 → `text-ink-you`(`#2c4f9e`,官方 tiles/pager 标题同款)。

### B7 logo hover 微歪

- 横幅品牌区 `group/logo`,「活页纸」三个字 `group-hover/logo:-rotate-6 duration-(--ll-dur-pop) ease-pop`(官方 logo 手法 #13)。实测 computed `rotate: -6deg`。副题不动。`prefers-reduced-motion` 下由 globals.css 统一关掉。

## 截图清单(docs/phase9b/shots/)

| 文件 | 内容 |
|---|---|
| **b1-touch-375-actions.png** | **375×812 触屏模拟(必交)**:图钉/⋯ 常驻可见,44px 触控盒,长标题换行不压动作 |
| b1-touch-375-menu-open.png | 触屏真实点按 ⋯ 打开菜单,整体在 375 视口内 |
| b1-touch-375-tab-menu.png | 分册签 ⋯ 下拉:「重命名」「删除分册」都没被下面的签盖住 |
| b1-touch-375-delete-confirm.png | 触屏删除确认框,铺满视口、盖住后面的卡片,默认聚焦「取消」 |
| b1-desktop-menu-open.png | 桌面真实鼠标点 ⋯ 打开菜单 |
| b1-desktop-delete-confirm.png | 桌面:确认框铺满视口 |
| b1-desktop-delete-confirm-midlist.png | 桌面:列表中段卡片的确认框盖住排在后面的所有卡片 |
| after-1-home-desktop.png | 桌面首页:长尾夹纸签栏、横幅无胶带、卡片动作常驻 |
| after-2-logo-hover.png | logo hover 微歪 |
| after-3-tab-swipe-hover.png | 「散页」签 hover 黄色马克笔横扫;选中的「全部」保持外抽微旋 |
| after-4-title-ink-you.png | 卡片标题 hover 变 ink-you 蓝 |
| after-5-note-h1-marker.png | 详情页 H1 马克笔垫底 |
| after-6-toc-hover.png | TOC 锚点 hover marker 橙线 |
| after-7-home-375.png | 375 触屏首页全貌 |
| after-8-home-dark.png | 深色抽查:首页 |
| after-9-note-dark.png | 深色抽查:详情页(H1 垫底在深色桌面下仍成立) |

> 左下角黑底「N」圆形按钮是 Next.js dev 徽标,生产模式不出现,不是产品 UI。
> 截图里出现了两条非本域的「今天的笔记 / 5 分钟前」等数据,是并行域(p9a/p9c)在同一个 Memos 实例上做验收留下的测试笔记,不是本域产物。

## 自验结果

| 验证 | 脚本 | 结果 |
|---|---|---|
| 触屏可达全链路(常驻透明度 / 44×44 / 长标题不压动作 / 真实触控打开菜单 / 置顶→取消置顶 / 移至分册→移回散页 / 分册签重命名下拉不被盖 / 删除确认框铺满视口盖住后面的卡片 / 真删+撤销 toast) | verify-phase9b.mjs | **38/38** |
| 桌面真实鼠标路径(菜单各项可点中且在视口内 / 确认框盖住后面所有卡片 / `focus-within` 提满) | verify-phase9b.mjs | 含在上面 |
| 控制台 0 error / 0 warning / 0 未捕获异常(含 hydration) | verify-phase9b.mjs | ✓ |
| `pnpm build` | — | 通过 |
| `pnpm lint` | — | 0 error(13 个 warning 全是既有脚本 verify-phase8.mjs 的 unused-vars,任务书允许;本域脚本 0 warning) |
| `pnpm exec tsc --noEmit` | — | 通过 |
| 测试数据清理 | — | 「测试-p9b-」前缀笔记 0 条残留 |

## 与任务书的偏差(须给理由)

1. **文件所有权:横幅改动落在 `src/app/page.tsx`,不是 `layout.tsx`**。任务书把「横幅/logo」归到 `layout.tsx`,但首页横幅(`PageHeader`)实际在 `src/app/page.tsx`;`layout.tsx` 只是 `<html>/<body>` 外壳,把首页专属的横幅搬进去会让它出现在 `/note/*` 等所有路由上。`page.tsx` 既不在「只许改」也不在「不许碰」清单里,且任务书明确把横幅/logo 判给本域——按精神归属做了最小改动(去 `tape="top"`、品牌区加 `group/logo`),未动 `page.tsx` 其他任何内容。**请主控确认这一处归属。**

2. **B2 长尾夹不走 `Paper` 的 `fastener` prop,直接渲染 `<Fastener>`**。`Paper` 内部调用 `binderClip` 时 `size` 是硬编码的 52,不暴露参数,给不出任务书要的 `size={38}`。直接渲染与官方用法一字不差,还省掉一次改 `ui/paper.tsx`(vendor 文件)。

3. **B1 范围比任务书字面多一处:侧栏分册签的 ⋯**。任务书写「覆盖 timeline-card 与详情页外的所有卡片入口」;分册签上的「重命名/删除分册」是同一类 hover-only 动作,手机上同样不可达,且 `shelf-sidebar.tsx` 在本域所有权内,所以一并处理了。详情页 compact ⋯ 按任务书不动。

4. **B1 顺带修了两处层叠 bug**(删除确认框被后面的卡片盖住 / 分册签下拉被下面的签盖住)。不在任务书里,但触屏上没有 Esc 可退,这两处会直接卡住用户;桌面也复现(截图见 `docs/phase8/shots/2-delete-confirm.png`——当时后面那张「测试-散页笔记」就画在确认框上面)。不修的话 B1 的「可达」是假的。

5. **B4 选了 ll-swipe 黄,不是 `bg-marker/55` 橙**。理由见上(橙 riso 影上叠橙会糊)。

## 观察(不在本域,未改,记录给主控)

- 深色模式下首页列表区标题「全部 · 置顶在前,按时间倒序」(`page.tsx` 的 `ListHeader`,`text-ink` / `text-pencil-text`)几乎看不见——`.dark` 下这两个 token 没有深色变体。master 同样存在,不是本域引入。p9c 的 `render-extra`/markdown 域或后续深色专项可以一起看。
- 首页在 375 视口下仍是两栏(侧栏 176px + 列表 ~140px),卡片窄到标题一行只能放 4–5 个字。这是 Phase 6 两栏布局的既定裁决(ia-spec §7),B1 只保证在这个宽度下动作可达,不改布局。

## 遗留

- 卡片动作在 `max-sm` 下独占一行,视觉上比宽卡多占 ~44px 高度。若后续首页在窄屏改成单栏(侧栏折叠),这个分支自然不触发,不用再改。
- 长尾夹位置按 168px 宽的分册签调的;若侧栏宽度改了,`-top-[30px]` 与 `left-[42%]` 需要跟着看一眼。

STATUS: DONE
