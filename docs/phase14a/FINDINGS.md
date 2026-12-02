# Phase 14a FINDINGS —— 详情页域(用户实测)

日期:2026-12-01 · 分支:`feature/p14a` · worktree:`app-p14a` · dev server:**3019**(未合并)

三条用户反馈全部落地。`pnpm build` 通过,`pnpm lint` 0 error(仅 `scripts/verify-pager.mjs`、
`scripts/verify-phase8.mjs` 里 3 条仓库既有 warning)。真实 CDP 量测:控制台 **0 error / 0 hydration 警告**。

## 1. 去除提示文案 ✅

`src/app/note/[uid]/page.tsx` 里那段常驻批注提示整段删除:

> 提示:在编辑器的「预览」里选中文字,可以加高亮、圈注、下划线、删除线或涂鸦。

删除后正文与页脚之间不再有多余的虚线与说明,`NoteFooter`(时间 · 字数)直接接在正文末段后,
再接操作区(画一笔 / 分享图)。CDP 断言:`document.body.innerText` 不含该文案,
`article footer` 存在、`article` 内不存在提示段落。

截图:`shots/1-detail-no-hint.png`(短笔记,页脚直接跟在正文后)。

## 2. 阅读页左侧留白平衡 ✅

### 问题量测(1440 视口,改前)

纸宽 768px,纸左缘 **335px**,右侧纸签索引 1105–1305px:

| 区域 | 改前 |
|---|---|
| 左缘 → 纸 | 335px 空桌面 |
| 纸 → 索引 | 24px |
| 索引 → 视口右缘 | 135px |
| 正文列中心 | 719(视口中心 720,居中) |

正文列本身是居中的,失衡来自**索引只在右侧**:视觉组(纸 + 索引)右移,左栏落空。

### 改法:索引从右侧移到左侧,填住左栏

只改一个定位类(`page.tsx`,未动 `toc.tsx`):

```diff
- className="absolute top-0 left-full ms-6 hidden w-52 xl:block"
+ className="absolute top-0 right-full me-6 hidden w-52 xl:block"
```

- **正文列仍在视口居中**:纸宽与 `max-w-3xl` 未改,正文列宽、字号、行高全部不动。
- **索引不占正文列宽**:仍是绝对定位在桌面留白里,只是换到左侧 —— 与官方 docs 页左侧
  纸签导航的位置角色一致,不挤压 PageSheet 版心。
- 窄屏行为不变:仍由 `xl:block` 控制,<1280px 不出现。

### 与官方 flip-card 页版心的对齐(按源码量得)

官方 docs 页无法在本机直接运行(`.tmp-ll-official` 只有源码、无 `package.json`/依赖),
因此按官方源码的布局链量算,而不是凭截图目测:

- `Shell.tsx` 的 `dk-layout`:`max-w-[100rem]`、`gap-2`、`px-4`,左侧 `NavPad` 宽 `w-64`(256px),
  主区 `lg:px-10`(40px)。
- `Page.tsx` 的 `docs-page`:`max-w-[72rem]`、`justify-center`、`gap-8`;`PageSheet width="lg"`
  = `max-w-4xl`(896px),右侧 `TableOfContents` `w-56`(224px)。
- 1440 视口、左侧导航展开时:官方 PageSheet 左缘 =
  `16 + 256 + 8 + 40 = 320px`。
- 本项目改后纸左缘 **331px**(CDP 实测),与官方版心相差 **11px**;左侧纸签索引
  99–307px,正好落在官方左侧导航(16–272px)所占的桌面留白带里。

改后量测:

| 区域 | 改后 |
|---|---|
| 左侧纸签索引 | 99–307px(w-52 = 208px) |
| 索引 → 纸 | 24px |
| 纸 | 331–1099px(768px,中心 715 / 视口中心 720) |
| 纸 → 视口右缘 | 341px |
| 横向溢出 | 无(`overflow-x-clip`,scrollWidth 未超视口) |

截图:`shots/3-wide-balance.png`(改后)、`shots/3b-wide-before.png`(改前对照)。

> 没有堆任何新装饰:左栏只多了一张本来就在页面上的纸签索引,没有新增胶带 / 贴纸 / 插画。

## 3. 返回按钮统一风格化 ✅

改前:「← 返回时间线」是 `"←"` 字符 + 系统下划线的普通文字链接,与本项目手绘语言脱节。

改后(`page.tsx`):

- **墨线箭头**:`Icon name="arrow-left"`(ink 引擎手绘箭头,`text-ink-you`),替换字符 `←`;
  与 `pager.tsx` 的上一篇箭头上同一套笔迹。
- **ll-swipe hover**:与顶栏导航同一组类 —— `hover:ll-swipe hover:text-ink`(马克笔横扫 +
  不规则圆角),链接从 `text-ink-soft` 变 `text-ink`。
- **位置 / 间距**:仍在纸外左上方;`px-2.5 py-1.5` 给出 32px 高点击区,`-ms-2.5`
  负外边距让箭头光学校准到纸左缘,不让 hover 横扫的内边距把文字顶进去。
  实测链接矩形 `left=321`、`top=32`、`w=116`、`h=32`,纸左缘 331 —— 箭头起点与纸边对齐。
- 文字仍是系统中文字体栈 + `font-bold`(§3.1:标题/正文/链接文字不手绘),手绘感来自
  箭头与 hover 马克笔。

CDP 断言:hover 后背景为 `--ll-hi-select`(实测 `srgb 0.973 0.863 0.298 / 0.62`),
文字色为 `--ll-ink`(实测 `rgb(42,36,32)`),`svg[data-icon="arrow-left"]` 存在。

截图:`shots/2-back-link-hover.png`(真实鼠标 hover 态)。

## 验证

| 验证 | 结果 |
|---|---|
| 提示文案已删(`innerText` 不含「提示:在编辑器的」) | ✅ |
| 页脚直接跟在正文后,`article` 内无提示段落 | ✅ |
| 返回链接:手绘箭头 + ll-swipe hover(背景/文字色实测) | ✅ |
| 纸居中:中心 715 vs 视口中心 720(滚动条/模拟器 5px 偏差) | ✅ |
| 左侧索引填住左栏:99–307px,与纸间距 24px | ✅ |
| 纸左缘 331px,官方 PageSheet 版心 320px(1440、导航展开) | ✅ 相差 11px |
| 无横向溢出 | ✅ |
| 控制台 error / hydration 警告 | 0 / 0 |
| `pnpm build` / `pnpm lint` | 通过,0 error |

复现脚本:`node scripts/shot-phase14a.mjs`(截图 + 量测,输出 JSON 断言)。

## 文件所有权自查

只改了 `src/app/note/[uid]/page.tsx`。

- `src/app/note/note.css`、`src/components/note/note-actions.tsx` 在允许清单内但**未改**
  —— 三条反馈都落在 JSX 结构与 Tailwind 类上,不需要新增 CSS。
- 未触碰:editor、render-extra、toc、shelf、layout、主页 page.tsx、CLAUDE.md。
- 新增:`scripts/shot-phase14a.mjs`、本文件、`docs/phase14a/shots/`。
-`.env.local` 从主 worktree 复用,gitignore,不提交。

## 偏差与观察

1. **官方 flip-card 页未实机截图**:本机 `.tmp-ll-official` 是源码抽取,没有依赖与入口,
   无法起官方站。版心对齐改用官方 `Shell.tsx` + `Page.tsx` 的布局链量算(320px vs 331px),
   并在 FINDINGS 里写明算法;若主控能起官方站,可直接用同一视口复核这 11px。
2. **索引换到左侧后,右侧只剩桌面留白**:这是「正文列居中 + 左栏被索引占用」的必然结果;
   没有为了填右侧再堆第二组装饰(§3.3 数量纪律)。

STATUS: DONE
