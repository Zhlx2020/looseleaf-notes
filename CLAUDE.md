# CLAUDE.md —— 手绘风笔记应用(Looseleaf × Memos)

本文件是 Claude Code 在本仓库的常驻约束。**每次会话开始先读本文件,再读 `docs/spike-findings.md`。**

---

## 1. 项目是什么

一个**功能少、主打手绘风**的笔记应用。

- 后端:**Memos 26.11.3**(MIT),原生二进制跑在 `http://localhost:8081`
- 前端:Next.js 16(App Router)+ React 19.3 + Tailwind v4.3 + **Looseleaf** 组件(MIT)
- 目录:`C:\Users\zlx\Documents\AIwork\qoder\app`
- 完整实施计划:`C:\Users\zlx\Documents\AIwork\qoder\PLAN-memos-looseleaf.md`

**"功能少"是主动取舍,不是未完成。** 不要建议加协作、实时同步、层级树、富文本全家桶、移动端、��色模式。

---

## 2. 当前进度

| 阶段 | 状态 |
|---|---|
| Phase 0 探测 | ✅ 已完成,结论在 `docs/spike-findings.md` |
| Phase 1 骨架与 BFF | ✅ 已补完并逐端点实测(`src/lib/memos/*`、`src/app/api/memos/*`) |
| Phase 2 纸面时间线 | ✅ 已完成(`src/app/page.tsx` + `src/components/timeline-*`) |
| Phase 3 笔记页与批注层 | ⬜ |
| Phase 4 画板与分享图 | ⬜ |
| Phase 5 打磨 | ⬜ |

---

## 3. 硬约束:手绘风格宪法

> 这是本项目最重要的约束。任何 UI 代码都必须逐条对照。

### 3.1 三层分区

| 层 | 位置 | 规则 |
|---|---|---|
| **正文层** | 笔记正文、**标题文字**、摘要、时间戳、标签、字数、列表、代码 | **完全不做手绘**。用系统中文字体栈,行高 ≥ 1.7 |
| **批注层** | 高亮、圈注、下划线、删除线、涂鸦 | **手绘**。这是手绘感的主要来源。**实现方式是内联包裹文字,不是绝对定位覆盖层**(见 §5.1) |
| **外壳层** | 纸底、页边、胶带、卡片轮廓、图标、按钮、分隔线、空状态 | **手绘** |

> **标题文字也不手绘。** 手写字体(`font-hand` / `font-script`)是拉丁手写体,中文必然 fallback 到系统字体,结果是"手写标题 + 宋体正文"的割裂 —— 比全用正常字体更糟。
> 中文标题的手绘感来自**装饰**而不是**字体**:标题下的手绘下划线 / 印章 / 斜箭头,以及 `ll-riso` 的套印错位质感。
> `ll-riso` 是 `text-shadow` 偏移,**不依赖字形轮廓,中文完全可用** —— 这是"手绘感来自印刷质感而非字体"的落地方式。

### 3.2 禁令

1. **禁止手写正文字体。** `Kevin Sans` 是拉丁手写体,中文会 fallback 到系统字体,造成"手绘壳 + 宋体字"的割裂。正文**和标题文字**都用系统中文字体栈。
2. **禁止在正文 DOM 上叠装饰 SVG。** 手绘感靠底下的纸 + 上的批注营造。
3. **禁止使用白名单之外的 Looseleaf 组件。**(见 3.3)
4. **禁止在表格 / 代码块 / 长列表里加手绘描边。**
5. **禁止手绘输入框边框。** 编辑区越朴素越好。
6. **禁止硬编码颜色。** 一律走 CSS 变量。
7. **禁止手绘数字**(日期、统计、字数、编号)—— 数字要能被扫读和比较。
8. **禁止手绘报错文案 / 空状态以外的功能态文案。**

### 3.3 手绘感的分寸:什么该手绘,什么不该

**该手绘**:纸面、卡片外框、胶带、回形针/图钉/订书钉、按钮描边、图标、空状态插画、分割线、标题下方的装饰线。

**不该手绘**:正文、标题文字、摘要、时间戳、标签、字数、搜索输入、菜单、报错文案、表格、代码块。

**反面清单(出现即视为设计失败)**:
- 正文抖动或旋转、卡片随机倾斜导致文字错位
- 纹理叠纹理
- 满屏红圈高亮、持续动画
- 低对比细线
- 每屏固定件(胶带/夹子/贴纸)超过 2–3 个
- 高饱和荧光色、金属渐变、彩虹渐变

**数量纪律**:贴纸**每屏最多一个**,且只在宽屏出现(参考上游 `cta-01`:`hidden @xl:block` + `absolute -start-5 -top-9`);胶带每屏只用一种。

### 3.4 上游最佳实践的结构原则(来自 Looseleaf 自己的 blocks)

官方 `cta-01` 是最权威的排版范本,照它的做法:

- **每个物件是一个具体的东西**,不是通用卡片:`Ticket`(带副券 stub)、`Notebook`、`IndexCard`、`Paper`。`Ticket` 有 `stock` / `stub` / `stubWidth` / `punched` / `seed`
- **副券承载次要信息**:stub 里放 Mascot(`size={84}`)和编号(`tracking-widest`)
- **间距用 container query**(`@container` + `@xl:`),不是断点
- **内容有最大宽度**(`mx-auto max-w-4xl`),纸本身 `max-w-none`
- **同类元素用不同 seed**(`seed="cta-ticket"` / `seed="cta-title"`),且**用业务 id 做 seed** —— 同一张纸刷新后形状不变,不同的纸形状各异
- **贴纸是装饰**:`pointer-events-none absolute`,压在容器外角落
- **标题用 Lettering 的思路**:`font-script` + `ll-riso` + `leading-[0.95]` + `tracking-tight` + `text-balance`,想要抖动再加 `Handwritten` 的 `strength`(拉丁才适用,中文跳过)
- **票据正文用 `font-type`(打字机风格)**,标题用 `font-script`,说明用 `font-hand` —— 中文版把后两者都换成系统字体,只保留"字体分工"的思路
- 上游的字体角色:`font-hand` 手写 / `font-script` 书法 / `font-type` 打字机 / `ll-num` 数字 / `ll-riso` 孔版印刷质感

### 3.5 配色规范

| 用途 | 值 | 对比度 |
|---|---|---|
| 纸面 | `#FAF6EC` | 暖白,**忌纯白** |
| 桌面背景(浅) | `#EDE7D9` | 纸之下的一层 |
| 桌面背景(深) | `#2A2723` | 跟随系统,见 §3.6 |
| 正文墨色 | `#292723` | ≈12:1,AAA |
| 强调 | `#9A3E16`(深红棕) | 实心按钮配白字 |
| 高亮 | `#F2D76B` | 只作背景,文字仍用墨色,**禁止白字** |
| 危险 | `#A61B1B` | |

> 四模型会议对强调色有两种主张:暖红棕 `#9A3E16` / 朱红 `#B91C1C` / 橙 `#E8762B`(三家),与墨蓝 `#2D5DA1`(qwen 一家)。
> **选暖色系**:墨蓝在纸面上偏"办公软件",与手绘风不搭;橙色作强调对比度不足(≈2.7:1),只能作图形不能作文字色。

**禁用**:纯黑 `#000`、荧光绿/青、高饱和紫/品红、金属渐变、彩虹渐变、大面积纯色胶带、浅纸上的纯白描边、浅黄底配白字、冷灰蓝纸底。

**危险操作不用手绘风**:删除确认弹窗、错误提示必须严肃 —— 手绘会让危险操作显得轻佻。

### 3.6 深色底策略(已定)

- **纸永远是浅色。** 深色只作用在**桌面/画布背景**。
  理由:手绘的前提是"墨在纸上",纸变深灰石纹是隐喻崩塌 —— **黑纸白描边是黑板,不是笔记**。描边色绑定纸色、不跟主题走,所以纸恒浅色时,深浅桌面直接复用同一套描边,零额外维护。
- **v1 不做深色开关、不设设置项、不在 UI 里解释。** 桌面背景跟随系统 `prefers-color-scheme` 是零维护的(不引入设置项);而做完整深色主题才是重头。跟随系统深色时,页面**仍是浅色纸 + 深色桌面**。
- **不要把纸色做成可切换的 token。** 一旦纸色可切,描边、高亮、阴影全要跟着做两套。
- 反面:不要在深色底上尝试把描边转浅色 —— 那会变成粉笔噪点。

### 3.7 Looseleaf 组件白名单(只有这些能用)

```
外壳层:paper  notebook  tape  doodle  icon  separator  fastener(内嵌于 paper/sidebar)
批注层:annotate  highlight  circled  underline  strike  scribble
基础件:button  input  textarea  tooltip  tabs  empty  scroll-area  checkbox  calendar
贴纸:  sticker  sticker-picker  stamp
正文层信息结构(Phase 5 新增,见下):code-block  table  polaroid
正文层信息结构(Phase 9c 新增,见下):quote
信息结构(Phase 38-44 新增,见下):typewriter  message  sidebar(family: sheet/skeleton/use-mobile)  bubble
数据可视化(Phase 42 新增,见下):chart(含 src/lib/ink/charts/*)
外壳层动态涂鸦(Phase 51 新增,**Phase 55 起停用**,见下):boil(含 src/lib/ink/recipes/boil-ink.ts)
```

其余未列出的组件(命令面板、看板、聊天输入框套件…)**一律不许用**。需要类似能力时,自己用普通 DOM + Tailwind 实现。

新增白名单必须先改本文件并说明理由。

**Phase 38-42 新增五个组件(2026-12-02)**:
- `typewriter` —— 打字机文本动画(空态标题/横幅副题等装饰位;支持 Intl.Segmenter 中文、尊重 reduced-motion)。不进正文信息层。
- `message` + `chat-align` —— 笔记内嵌对话渲染(p41)。内容语法 = ` ```chat ` 围栏块,每行 `说话人: 内容`,「我」对齐 end、其余 start;存储仍是纯文本,零 HTML。
- `bubble`(含 `bubble-ink` recipe)—— 对话气泡本体(p44):手绘毛毡笔描边+固体填充,发送/对方两种笔色,cloud/sticky 形状;说话人身份只决定 align 与 pen,不改变存储。
- `sidebar`(含 `sheet`/`skeleton`/`use-mobile` 依赖)—— 首页左栏官方化(p40,用户看图定版)。行模型 + 官方选中态(马克笔横扫+手绘括号)+ 移动端 Sheet 抽屉;功能(分册 CRUD/日历/权限门禁/防重)全部移植在 shelf-sidebar-v2。
- `chart`(含 `src/lib/ink/charts/*` 7 个 lib)—— 手绘图表子系统(p42)。首页右栏「纸张统计卡」用近 14 天新增柱状/分册分布;只展示可从笔记推算的真实数据,**不做浏览埋点、不造假指标**。

**Phase 5 新增三个组件(2026-11-30)**:
- `code-block` —— GFM 代码块渲染(BRIEF-richer 任务 A)。打字机字体 + 语法高亮,是正文层的信息结构,不是手绘装饰;组件自带深色代码底,是「纸上的物件」。
- `table` —— GFM 表格渲染(BRIEF-richer 任务 B)。点阵纸底 + 铅笔线,自带 sticky 表头变体;表格属于正文层信息结构。
- `polaroid` —— Markdown 图片渲染(BRIEF-images 任务 F)。宝丽来照片框;说明文字是「物件上的手写」(组件自用 `font-script`),不是正文。

三者均已 vendor 进仓库,理由:它们承载的是**正文层的信息结构**(代码/表格/图片),手绘感来自上游组件自带,不叠加胶带/贴纸 —— 与 §3.2-4「禁止在表格/代码块/长列表里加手绘描边」一致。

**Phase 33 新增一个组件(2026-12-01)**:
- `calendar` —— 官方月历(react-day-picker v10),放在首页侧栏纸签下方做「按日期筛选」。手绘感来自组件自带的手绘格线、选中圈注、今日下划线与禁用斜线;`react-day-picker@^10` 为新增依赖,已写进 `package.json`。**日历上的日期/月份/星期文字在封装层改回系统中文字体栈 + `tabular-nums`,不沿用组件的 `font-script`**(§3.1 标题与数字不手绘);「今天」下划线、圈选等装饰保留。日期的 CEL 过滤实测见 `scripts/probe-phase33-cel.py`(`created_ts` + `timestamp("...")`)。

**Phase 51 新增一个组件(2026-12-02)**:
- `boil`(含 `src/lib/ink/recipes/boil-ink.ts`)—— 官方「手绘动画」容器:约 6fps 在几帧之间换种子重画,让线条像手绘动画那样轻微抖动。**Phase 55 起首页不再使用**(见下),组件本体保留在仓库里(vendored 上游代码不许改)。
  - 官方组件自带全部节制:reduced-motion(系统设置 / `data-motion="reduced"`)→ 静止第一帧且不跑定时器;滚出视口 / 标签页隐藏 → 停帧;只动线条,不动布局、不动内容、不抢焦点。
  - 本项目另加**视口下限**:`<1280px` 不渲染(窄屏桌面留白不足,涂鸦会压到正文)。
  - 理由:用户要求首页有「克制的手绘动态」,而官方没有可单独 vendor 的 CSS 版 boil(仓库里已有的 `ll-boil` utility 是背景条位移,与手绘抖动无关)—— 用官方组件本体,不自搓动画。

**Phase 55 首页涂鸦改造(2026-12-02)**:
- **Boil 沸腾动画整体撤掉** —— 用户反馈首页那两处「沸腾涂鸦」(纸签栏下的小叶、统计卡下的小星)太闹。`src/components/chrome/boil-doodle.tsx` 已删除,改为 `src/components/chrome/desk-doodle.tsx` 的 `DeskDoodle`:**只用官方 `Doodle`,不套 `Boil`** —— 手绘感来自笔迹本身,不来自动。
- 现存 4 枚静态涂鸦、2 个装饰位:纸签栏下方一簇 `leaf` + `book`;统计卡下方 `cup` + `sparkle`(咖啡杯与桌面右下角的咖啡渍同一叙事)。候选涂鸦的实测对照见 `docs/phase55/shots/spike-doodles.png`。
- 纪律:只在 xl(≥1280)渲染、单枚 ≤40px、`aria-hidden` + `pointer-events-none`、用业务 id 当 seed(刷新形状不跳)、颜色走 `--ll-*` token。
- 静止即静止 —— 没有定时器,`prefers-reduced-motion` 与常规模式行为完全一致(这本来就是"不动画"的前提)。

**Phase 9c 新增两个组件(2026-12-01)**:
- `checkbox` —— GFM 任务列表的阅读态渲染(`- [ ]` / `- [x]` 换成手绘勾选框)。只读展示,不接交互;渲染时经 post-hydration 包装(`task-checkbox.tsx`),SSR 先出原生 input,mount 后再换手绘盒子,避免 hydration mismatch。
- `quote` —— blockquote 的手绘引用线(上下两对手绘引号)。引文文字仍按正文层处理:渲染映射里覆盖掉组件自带的 `font-script`(拉丁手写体,中文会 fallback 割裂),换成系统中文字体栈。

### 3.8 已 vendor 的文件位置

- 组件:`src/components/ui/*.tsx`
- ink 引擎:`src/lib/ink/`
- **全部已 vendor 进仓库,不要在构建时从远程 registry 拉取**(上游仅 9 次提交,API 未稳定)

### 3.9 外壳层有哪些能力可用(读源码得出)

`Paper` 的 props,纸面感基本都由它提供:

| prop | 作用 |
|---|---|
| `stock` | 纸纹(如点阵、横线) |
| `edge` | 裁切边 |
| `curl` | **纸页卷角** —— 纸感的关键 |
| `tape` / `tapeKind` | 胶带:`corner` / `top` / `both` |
| `fastener` | 回形针 / 图钉 / 订书钉 / 长尾夹 |
| `rules` | 横线 |
| `shadow` / `tilt` | 阴影与歪斜 |
| `seed` | **种子化** —— 决定这张纸的折角与歪斜形状 |
| `as` | 换语义标签(`article` / `section` / `li` …) |

`Sticker`:`name` / `size` / **`peel`**(撕起的边)/ `rotate`(`"auto"`)/ `border` / `shadow` / `seed` / `label`。

**`seed` 要用 memo 的 id**。Looseleaf 所有绘制都由 seed 决定,同一 seed 永远画出同一条线 —— 用 id 当 seed,每张纸的歪斜与折角稳定且各不相同,刷新页面不会跳。

### 3.10 笔记状态可用的贴纸

88 个贴纸里,7 个 `stamp-*` 印章系列最适合当状态标记:
`stamp-draft` `stamp-new` `stamp-urgent` `stamp-approved` `stamp-paid` `stamp-received` `stamp-void`

其余可用的:`thinking-face`(灵感/存疑)、`done`(完成)、`exclamation-badge`、`question-badge`、`first-place`、`pencil-cup`、`highlighter`、`notebook`。

状态名到贴纸名的映射放在 `src/lib/memos/meta.ts` 旁边,便于统一改。

### 3.11 布局规格(已定,照做)

完整依据见 `docs/decisions/2026-11-30-layout-spec.md`。核心数字:

**时间线 `/`**

| 项 | 值 |
|---|---|
| 内容最大宽 | 680px |
| 卡片间距 | 20px |
| 卡片内边距 | 24px 28px |
| 标题 | 20px / 28px / 700 |
| 摘要 | 14px / 24px,最多两行 |
| 时间 | 12px / 20px,超过 24h 显示绝对日期 |
| 卡片倾斜 | ±0.6° 交替,由 seed 决定 |
| 桌面两侧留白 | ≥ 48px;≤680px 时贴边 16px |

**详情 `/note/[uid]`**

| 项 | 值 |
|---|---|
| 纸宽 | 840px |
| 正文列宽 | 640px(中文 28–38 字/行) |
| 正文 | 18px / 1.9,段后 20px |
| H1 | 28px / 40px,后接 28px |
| 纸顶 / 底留白 | 48px / 80px |
| 纸倾斜 | **不旋转**(详情页要端正) |

**投影**(轻,不要厚黑浮卡):
```css
box-shadow: 0 1px 2px rgb(41 39 35 / 8%), 0 12px 32px rgb(41 39 35 / 10%);
```

**信息层次**:标题 / 摘要 / 时间 / 状态贴纸四项**刚好**,不要加标签、作者、字数、面包屑、侧栏、分享胶囊。
状态**只展示优先级最高的一枚**,52px,旋转 −6°,透明度 85%。

**新建入口**(产品缺口,必须补):时间线**置顶的一张空白卡**,高 88px,内边距 20×24px,左侧 24px 手绘铅笔,中间「写一张」18px/600,右侧快捷键提示「N」。**不要悬浮按钮** —— FAB 是 Material 语言,浮在纸上像粘了块塑料。

**编辑器** `/note/new`:**零 HTML 原则(2026-11-30 用户定版)** —— 用户只和按钮/选区/光标打交道,一切标记由应用写入;任何要用户手打 `<span data-annot>` 或表格竖线的路径都不合格。
单栏 Markdown,Tabs 切「写入 / 预览」;纸宽 840px、编辑区 680px、最小高 56vh、17px/32px;Tabs 左上、40px 保存按钮右上;**不设标题框**(沿用推导标题);自动保存 400ms 防抖。

**工具栏(一行)**:`[高亮][圈注][下划线][删除线][涂鸦] | [B][I][H] | [列表][待办][引用] | [代码块][表格][插图][分隔线] | [#标签]`
- 批注 ×5:**写模式选区直接包裹** —— textarea 的 selectionStart/End 精确无歧义,用 `setRangeText` 保持原生撤销栈;重复同类 = toggle 解包;无选区置灰
- 表格按钮插入 3×3 GFM 骨架(**用户永不手打竖线**);代码块按钮插入围栏 + 光标居中;插图按钮走 uploadAttachment
- 详细交互规格见 `BRIEF-editor.md`(执行时从 `qoder/app-polish/BRIEF-editor.md` 取)

**批注交互(预览态,第二路径)**:预览里选中文字 → 选区**下方** 8px 弹出纸签,高 36px,纸色底 + 手绘描边,5 个 24px 图标。Esc 或点空白关闭。
点击后**映射回源码包裹**:取选区精确文本,在源码中定位(比例位置选最近出现,跳过已包裹区段;找不到唯一匹配降级为首现)。**写模式选区包裹是主路径**。

**空状态**:一张已展开的空白卡(560×300),「纸上还空着。」24/34 + 「先写一句,标题会自己长出来。」14/24 + 40px 强调色「写下第一张」。**光标已在闪**。

**示例**:不写进 Memos。空状态放次按钮「看看批注示例」打开**本地只读样张**;点「写一张」时编辑器**预填一段含批注的示例**,用户可直接看到效果。

**两个必须防的流失点**:
1. **批注发现不了** —— 选中→弹纸签是隐藏路径。对策:示例样张 + 编辑器预填 + 详情页常驻批注提示
2. **第一次编辑** —— 纸让人预期"直接写",Markdown 符号像开发工具。对策:默认收起语法帮助,placeholder 用「从今天卡住我的一件事写起…」,保存成功盖「SAVED」小圆章而不是系统 Toast

---

## 4. 笔记管理体系(已定,Phase 6 实施)

完整依据见 `docs/decisions/2026-11-30-ia-spec.md`。核心:

- **分册 = Memos Space**,主分类,扁平不嵌套,预期 3-12 个;未归属 = 虚拟分册「散页」(space 为空)
- **标签 = Memos tags**(正文 `#标签` 自动提取),横切主题,每篇 ≤3
- **布局两栏**:左侧纸签栏(分类)+ 右侧列表;详情仍是**独立纸面页**(批注测量与画板需要完整宽度,不做三栏)
- **首页 = 「全部」**(现时间线并入:置顶区 + 倒序);「归档」独立入口,默认列表不含归档
- **侧栏形态**:桌边一排牛皮纸索引签,竖向错位叠放 + 顶部短胶带 + 笔记数;选中签外抽 4-6px 微旋转;「全部」牛皮纸签、「散页」灰白纸、「归档」收纳盒
- **管理动作**:置顶=一等(图钉);移至分册/归档/删除进 `⋯` 菜单;删除分册不级联(N 条笔记移到「散页」);**删除一律用严肃标准确认框**(灰白底、正文字体、红色实心按钮、默认聚焦取消、5 秒撤销 toast)—— 危险操作不用手绘元素
- **搜索**:列表顶部常驻,范围随当前分册。**服务端全文过滤** `content.contains("词")`(实测中文可用,Unicode case-folded;多词 `&&` 组合;含引号输入需拒搜或剥引号)—— **不要前端拉全量过滤**;前端只做命中高亮(官方 search-match.ts 思路)。注意 `space != null` 会 400,散页用 `space == null`
- **标签 UI**:侧栏底部可折叠常用 Top10;编辑时 `#` 补全;详情页标签小纸贴
- **迁移零成本**:存量笔记无 space 自动落「散页」

---

## 5. Memos API 契约(实测,不是 proto 推测)

完整实测记录见 `docs/spike-findings.md`。最容易踩的四个坑:

1. **请求体是扁平的 Memo**,不是 `{"memo":{...}}`:
   `POST /api/memos` body = `{"content":"...","visibility":"PRIVATE"}`
2. **`updateMask` 是 query 参数**:
   `PATCH /api/memos/<id>?updateMask=content` body = `{"name":"memos/<id>","content":"..."}`
   不带 mask 会 400 `invalid update path: name`
3. **路径不带 `/v1`**:`/api/memos`,不是 `/api/v1/memos`
4. **附件是分块协议**,不是 multipart:`POST /api/attachments:upload`,body 含 `spec`/`writeOffset`/`data`(base64)/`finishWrite`,单次上限 2MB

其他要点:
- CEL filter:`parent == null`、`space == 'spaces/<uuid>'`、`creator == 'users/<name>'` 可用;`tags` 是 list,只能用 `"x" in tags`,不能用 `!=`
- `Memo.tags` 与 `Memo.property` 是**只读**,`property.title` 永远是空,标题要自己从 content 推导
- 中文与 emoji 存储**完全无损**
- PAT 存在 `.env.local`,**只用于服务端**,任何情况下不得出现在前端代码、日志或提交里

---

## 5. 手绘元数据与批注的存储方案(已定)

### 5.1 批注是内联包裹,不是覆盖层

**实测 Looseleaf 源码得出的结论**(不是推测):

- `Highlight` / `Circled` / `Underline` / `Strike` / `Scribble` 都是**包裹 children 的 inline 元素**(`<mark>` / `<span>`),自身 `position: relative; isolate`
- 笔迹由 `useMarkInk` 在**运行时测量**得出:用 `getClientRects()` 取元素的行矩形 → `mergeLineRects` 合并同一行的多个矩形 → 每个矩形生成一个绝对定位的 SVG(`z-index:-1` 或 `1`)
- `ResizeObserver` / `MutationObserver` / `document.fonts.ready` 都会触发重新测量重绘

**所以批注必须包住它要标注的文字,不能做成浮在正文上方的覆盖层。** 覆盖层方案既做不到贴合换行,也拿不到 `getClientRects()`。

### 5.2 批注用标准内联 HTML 承载,不用自造 Markdown 语法,也不用字符偏移量

**决策**:批注以**标准 Markdown 允许的内联 HTML** 存在正文里,渲染时由我们的 markdown 渲染器拦截这些标签,换成对应的 Looseleaf 批注组件。

| 批注 | 存储 | Memos sanitizer 是否放行 |
|---|---|---|
| 圈注 | `<span data-annot="circle">文字</span>` | ✅ `span` 允许 `data-` 前缀属性 |
| 高亮 | `<span data-annot="highlight">文字</span>` | ✅ 同上 |
| 下划线 | `<span data-annot="underline">文字</span>` | ✅ 同上 |
| 涂鸦 | `<span data-annot="scribble">文字</span>` | ✅ 同上 |
| 删除线 | `<s>文字</s>` | ✅ `s` 在白名单里 |

**为什么用 `span[data-annot]` 而不是 `<mark>` / `<u>`**:
Memos 的 `web/src/lib/html-sanitize-schema.ts` 里 `ALLOWED_TAGS` **不含 `mark` 和 `u`**(含 `s` `del` `span` `strike` `strong`),但 `ELEMENT_ATTRIBUTE_PREFIXES` 明确写着 `span: ["aria-", "data-"]`。
即:**`span` + `data-annot` 是 Memos 白名单里唯一能完整存下批注语义的形式** —— 在 Memos 官方 UI 里也能正常渲染,不会露出源码,只是没有笔迹(语义降级)。
用 `<mark>` `<u>` 的话,我们的前端能渲染,但 Memos 那边会被剥掉。

**为什么不用 `{from, to}` 偏移量**:
- 文本一改,偏移量全部失效,需要额外的锚点与重定位逻辑
- 中文的 UTF-16 code unit 偏移与用户感知的字/词边界不一致,emoji 又是另一套 —— 偏移量方案在中文场景下会持续出错
- 批注跟着文字走,永不错位

**为什么不用 `==高亮==` / `~~删除线~~` 这类自造语法**(2026-11-30 三模型会议一致推翻我原方案):
- **`==` 不是 Memos 的语法**(实测:Memos 的 memo 扩展只有 math / footnotes / tags / mentions / codeHighlight / mermaid)
- `==` 不是 CommonMark 的一部分,第三方客户端直接显示原始符号
- `~~` 与删除线语义冲突,不同解析器处理不一致
- 嵌套、跨段、转义、搜索、复制、源码编辑往返都很脆;CJK 引号还会触发 flanking 规则不配对
- 需要自研 markdown 扩展语法,长期维护成本高

**必须做的安全处理**:
- 渲染前 **sanitize**,只放行白名单标签(`span` `s` `u` `mark` `del` `strong` `em` `code` `a` 等)与白名单属性(`data-annot`),**事件属性与 style 一律剥离**
- 用户自己在正文里手写 `<span data-annot="highlight">` 是允许的(视作普通批注),但**绝不能让任意 HTML / script / 事件属性进入**
- 注意:笔记正文可能来自 AI 生成或外部导入,sanitize 不是可选项

### 5.3 两条必须实测的中文渲染风险

| 风险 | 原因 | 怎么验 |
|---|---|---|
| **字体度量偏移** | `useMarkInk` 的 `fontRatios` 用 canvas `measureText("x")` / `("p")` 测**拉丁字形**的 ascent/descent。中文 fallback 字体的 ascender/descender 比例与拉丁差异大,下划线与高亮的垂直位置可能整体偏移或压到字上 | 渲染一段中文并加高亮/下划线,截图逐条看位置 |
| **SSR hydration** | `drawn` 初始为空数组(需客户端测量才有),SSR 输出 0 个 SVG、客户端输出 N 个。`suppressHydrationWarning` 只加在 `<g>` 上,数量不一致仍可能报 mismatch | 在 Next 的 App Router 下渲染含批注的页面,看控制台有没有 hydration 警告 |
| **行矩形测量溢出** | `useMarkInk` 用 `host.getClientRects()`。批注跨到 `<strong>` 或链接里时,浏览器可能返回覆盖整行的**单个大矩形**,笔迹会盖到相邻内容 | 用 `Range.selectNodeContents()` 取 TextNode 的矩形再按行合并(上游 `mergeLineRects` 只合并同一行的多个矩形,处理不了这种情况) |

> 视觉验证 spike 的实测结论(2026-11-30):**控制台 0 条 error/warn,hydration 风险未发生;中文高亮与圈注的位置贴合,未见明显偏移。**
> 但 `getClientRects` 那条只在纯文本段落上验过,跨越行内元素的情况还没验 —— Phase 3 必须补测。

这两条都只能靠实际渲染发现,不能靠推理。**Phase 3 开工先做这个最小验证。**

### 5.4 笔记级元数据(贴纸状态等)

用 HTML 注释编码在正文首行:

```
<!--ll:{"sticker":"todo"}-->
正文内容
```

编解码在 `src/lib/memos/meta.ts`(`encodeMeta` / `decodeMeta`)。
BFF 负责剥离与还原,前端拿到的 `note.content` 永远不含标记,`note.meta` 是解析后的对象。

---

## 6. 已知问题清单(已实测,待修)

以下都是**验证过的事实**,不是猜测。修的时候按顺序来。

| # | 问题 | 证据 | 建议修法 |
|---|---|---|---|
| P1 | `<html lang="en">` | `src/app/layout.tsx` | 改成 `lang="zh-CN"`,中文排版与读屏都需要 |
| P2 | `next/font/google` 引入 Geist / Geist_Mono / IBM_Plex_Mono | `src/app/layout.tsx` | **构建期要连 Google Fonts**。按风格宪法正文用系统中文字体栈,应改为 `next/font/local` 或直接用系统字体栈,去掉构建期外网依赖 |
| P3 | 运行期从 GitHub Pages 拉字体 CSS | `src/lib/ink/react/defs.tsx:88` 的 `KEVIN_SANS_CSS` → `ensureInkFonts()` 注入 `<link>` | 自托管/离线会失效。且 Kevin Sans 是拉丁手写体,中文用不上。要么把字体文件 vendor 进来,要么禁掉这次注入 |
| P4 | `metadata.title = "Create Next App"` | `src/app/layout.tsx` | 改成产品名 |

> P2 / P3 一起构成"外网依赖"问题:离线部署时构建可能失败、运行期字体丢失。

### 6.1 搜索/批注的架构性盲区(已实测定性,不改方案)

| 问题 | 证据 | 结论 |
|---|---|---|
| **contains 跨标签搜索盲区**(glm 指出) | 搜索词横跨批注边界时(如搜「高亮的文字」命中 `<span data-annot="highlight">高亮的文字</span>` 的前后两半)服务端 `content.contains('词')` 搜不到 —— 因为源码里夹着 HTML 标签字符 | Memos CEL 架构限制(全文匹配的是源码字符串,不是渲染后的纯文本),**不改存储方案**;v1 接受 |
| 跨空行批注被 CommonMark type-7 截断 | `<span data-annot="highlight">A\n\nB</span>` 渲染后 `B` 掉出 span、笔迹不再覆盖 B(实测 hast 树:`A` 留在 span 内,`B` 变成独立段落) | **已知限制**,如实记录;写模式下用户正常不会选中跨空行内容加批注,编辑器 tokenize 层对跨空行仍完整遮蔽(overlay 不依赖 markdown 分块) |

> 前者与「前端命中高亮只在列表层」同一根源:正文服务端过滤是字符串 contains,不是渲染后的 DOM 文本。

### 6.2 组件 backlog(第六轮会议 20261201-091424,未排期)

以下候选组件/能力经会议讨论列入 backlog,**未进白名单**,做之前先按 §3.7 流程改本文件:

- `index-card` 本尊整换 —— 用官方 index-card 组件替换现有自拼的索引卡形态
- `desk-knob` 桌面杂物开关 —— 桌面装饰物的显隐开关
- ⌘K 命令面板
- `flip-card` 闪卡
- `print:hidden` 打印态
- `font-script` 拉丁铺开 —— 手写体在拉丁文本场景的铺开使用
- `dk-steps` 手写序号

---

## 7. Next 16 变更点速查

以下是本项目会碰到的 Next 16 与旧版不同的点:

| 场景 | 结论 |
|---|---|
| Route Handler 的动态参数 | `export async function GET(req: Request, ctx: RouteContext<"/api/memos/[uid]">)` 然后 `const { uid } = await ctx.params`。**params 是 Promise** |
| 页面/布局的 props 类型 | `LayoutProps<"/">` / `PageProps<"/route">` 是 Next 16 的内建泛型,别手写 `{ children: ReactNode }` |
| `export const dynamic = "force-dynamic"` | **与 `cacheComponents` 不兼容,会直接构建失败**。Route Handler 用了 `request` 就是动态的,不需要声明 |
| 错误边界 | `error.tsx` 必须是 Client Component,签名是 `({ error, reset })` |
| `next/font` | `next/font/google` 构建期要联网;离线项目用 `next/font/local` |
| **第三方 React 组件** | `react-markdown` v10 **没有** `"use client"` 指令,直接放进 Server Component 会报 "You're importing a component that needs useState"。要自己包一层 `"use client"` 的客户端组件 |
| Markdown 管线 | `remark-parse → remark-gfm → remark-rehype → rehype-raw → rehype-sanitize`。**漏掉 `remark-rehype` 会报 `Cannot compile 'paragraph' node`** |

---

## 8. 执行规则

1. **按阶段推进**,不跳阶段,不并行开新阶段。
2. 每阶段结束:`pnpm build` 通过 → `pnpm lint` 通过 → 提交一个 commit。
3. **需要事实依据时先实测**(curl 真实 Memos、读 `src/lib/ink/` 源码),不要凭记忆或推测写代码。
4. 遇到与第 3 节风格宪法冲突的实现,**停下来问**,不要自行发挥。
5. commit message 用中文,格式 `feat(phase2): 标题` + 要点列表。
6. 不要修改 `src/lib/ink/**` 与 `src/components/ui/**` 里的 vendored 代码 —— 那是上游源码,改了就要记录原因。

---

## 9. 环境

```bash
# Memos 后端(已在跑,若挂了用这条重启)
cd C:/Users/zlx/Documents/AIwork/qoder/.memos-local
./memos.exe --port 8081 --data ./data

# 前端
cd C:/Users/zlx/Documents/AIwork/qoder/app
pnpm dev        # http://localhost:3000
pnpm build
pnpm lint
```

`.env.local` 已配好 `MEMOS_BASE_URL` 与 `MEMOS_PAT`。

GitHub 拉取需要代理 `http://127.0.0.1:10808`。
