# Phase 13a 补丁 —— 用户实测五条小任务

日期:2026-12-01 · 分支:`feature/p13a` · worktree:`app-p13a` · dev:3013

用户实测 + 主控修复项,已裁决五条。全部落地,真实浏览器回归 **21/21 通过**,`pnpm build` / `pnpm lint` 通过,控制台 0 error、0 hydration 警告。

## ① 首页左侧栏滚动不跟随 → sticky

`shelf-sidebar.tsx` 的 `<nav aria-label="分册">` 加:

```
sticky top-14 self-start
```

- `top-14` = 56px,正好是本项目顶栏(sticky `h-14` + `pt-2`)的高度;官方 `NavPad` 用的是 `sticky top-[4.75rem]`,这里是同构的本项目数值。
- **`self-start` 是关键**:父容器是 flex,默认 `align-items: stretch` 会把 nav 拉到与右列等高,sticky 永远不触发。收缩到内容高度后才有可粘的剩余空间。
- 侧栏内部 `pt-5` 保留,「全部」签顶探出的短胶带仍在顶栏之下,不重叠。

实测:滚动 `scrollY=700` 后 nav 的 `getBoundingClientRect().top` 前后都是 56px;`position` 计算为 `sticky`, `align-self` 为 `flow-start`。

## ② 删除「置顶在前,按时间倒序」提示

`page.tsx` 的 `ListHeader` 只保留签头文字(全部 / 散页 / 归档 / 分册名),删掉后面的 `<span>` 提示。

配套把 `globals.css` print 规则里描述旧文案的注释同步成「列表区标题(签头)」,选择器 `main section > h2` 不变。

## ③ 标签行附近元素风格统一(搜索 / 标签行 / 分隔)

统一到同一套「次要控件」语言,**全部走 token,零硬编码**:

| 元素 | 统一后 |
|---|---|
| 顶栏搜索框 | `rounded-sm` + `border-line-soft` + `bg-paper` + `text-sm`;focus 时 `border-pencil-mark` |
| 标签折叠头 | `text-[0.8rem]` + `text-pencil-text`;计数用 `ll-num` |
| 标签 chip | `inline-flex h-7 items-center rounded-sm border border-line-soft bg-paper px-2 text-[0.8rem]`;选中态 `bg-sticky-yellow` |
| 标签行分隔线 | `border-line-soft`(与搜索框、chip 同一个铅笔灰) |

之前搜索框是 `border-pencil-mark/45`、标签是 `/40` + `rounded-full` + `0.72rem`、分隔线是 `line-soft`,同一屏出现三种铅笔灰与两种圆角。现在 computed style 实测三者 border 完全相同(`color(srgb 0.556863 0.533333 0.498039 / 0.55)`)、圆角同为 6px、chip 字号 12.8px。

## ④ 增强风格化(官方 Empty + Mascot / 页脚落款 / 桌面物件)

### 空态与空分册:官方 `Empty` + `Mascot`

`timeline-empty.tsx` 改用官方 `Empty / EmptyHeader / EmptyMedia / EmptyTitle / EmptyDescription / EmptyContent` 结构(与 `not-found`、`TimelineError` 同一套)。按官方 examples/empty 的写法,`EmptyMedia` 用**默认变体** + `pose` + `size={112}`,不套 `variant="icon"` 的 44px 图标底框——吉祥物自身就是插画。

三种空态各有姿势与文案:

| 场景 | 姿势 | 标题 |
|---|---|---|
| 全部为空 | `write`(递铅笔) | 纸上还空着 |
| 空分册(0 条) | `think`(这一册还没想好) | 「分册名」还是空的 |
| 搜索无命中 | `search`(放大镜) | 没有匹配的笔记 |

空分册的 `bookTitle` 由 `WorkspaceBody` 传入 `WorkspaceContent` → `TimelineEmpty`,空态因此能说清「你在哪一册」。标题旁的闪烁光标只在非搜索空态保留(§3.11「光标已在闪」)。

### 页脚纸条落款(官方 SiteFooter 的极小等价)

新增 `src/components/chrome/site-footer.tsx`,挂在 `layout.tsx` 的 `<body>` 末尾:

- 一张 `Paper stock="slip"` 纸条,`tilt={0.6}`、`shadow="slip"`,是「桌上一张写好的纸条」,不是通用 footer 条。
- 文字「活页纸 · 把今天写下来 | 纸上有墨,就够了」走正文层系统字体栈,不手绘(§3.1)。
- `print:hidden`——真纸上不需要 App 的落款。

### 桌面角落回形针

Phase 11a S6 的 `DeskClip` 已存在(`fixed end-6 bottom-6`,48px,`aria-hidden`,`lg` 以上出现,`print:hidden`,forced-colors 隐藏),本次回归确认仍在,**没有再加第二枚**——避免违反「每屏固定件 ≤2-3」。

**每屏新增装饰计数**:空态页 = 吉祥物 1 + 回形针 1(页脚在首屏之外)= 2;列表页 = 页脚 1 + 回形针 1 = 2。不超预算。

## ⑤ 修复 p14d 报告的既有问题:`textureCssVars()` 的 `<style>` 进 `<head>`

`layout.tsx` 原来是:

```tsx
<html>
  <style dangerouslySetInnerHTML={{ __html: textureCssVars() }} />
  <body>…
```

React 会报「`<style>` cannot be a child of `<html>`」,dev 左下角出现 issues 徽章。现在改为:

```tsx
<html>
  <head>
    <style dangerouslySetInnerHTML={{ __html: textureCssVars() }} />
  </head>
  <body>…
```

实测:`document.head` 内的 `<style>` 含 `--ll-tex-linen`;`document.documentElement` 的直接子元素中不再有 `STYLE`;控制台无 hydration / `<style>` 子节点警告。

## 验证

`scripts/verify-p13a-followup.mjs`(CDP 真浏览器,`P13A_BASE=http://localhost:3013`):**21/21 通过**。

覆盖:sticky computed style + 滚动前后 top 不变;列表标题无旧提示;搜索/标签/分隔三者 border、圆角、字号一致;空分册 `Empty` + `think` + 分册名标题;搜索空态 `search`;页脚 Paper + 落款文案 + 桌面物件;纸纹 `<style>` 在 head;无 hydration 警告。

`pnpm build` 通过(Next 16.4.6 Turbopack,11/11 静态页);`pnpm lint` 通过(仅 3 个既有 verify-pager/phase8 unused-vars warning,与本次无关)。

## 截图(`docs/phase13a/shots-followup/`)

| 文件 | 内容 |
|---|---|
| `1-home.png` | 首页:签头只留「全部」,标签行与搜索框同一铅笔灰/圆角 |
| `2-sidebar-sticky.png` | 滚动 700px 后侧栏纸签仍停在顶栏下(56px) |
| `3-tags-style.png` | 展开标签行:chip 与搜索框同款描边、圆角、字号 |
| `4-empty-book.png` | 空分册:「手绘笔记」还是空的 + think 吉祥物 |
| `5-empty-search.png` | 搜索无命中:search 吉祥物 + 跨批注边界提示 |
| `6-footer.png` | 页脚纸条落款(bottom scroll) |

## 文件清单

**新增**
- `src/components/chrome/site-footer.tsx`
- `scripts/verify-p13a-followup.mjs`
- `docs/phase13a/FINDINGS-followup.md`、`docs/phase13a/shots-followup/*.png`

**修改**
- `src/app/layout.tsx` —— texture `<style>` 进 `<head>`;挂 `<SiteFooter />`
- `src/app/page.tsx` —— 删列表提示;空态传 `bookTitle`
- `src/components/timeline-empty.tsx` —— 官方 `Empty` + `Mascot` 三态
- `src/components/shelf/shelf-sidebar.tsx` —— 侧栏 sticky
- `src/components/timeline-list.tsx` —— 标签行样式统一
- `src/components/chrome/topbar.tsx` —— 搜索框 border 统一为 `line-soft`
- `src/app/globals.css` —— print 注释同步(选择器未变)

**没碰**:`src/lib/ink/**`、`src/components/ui/**`(vendored)、编辑器 / 渲染管线 / 数据层。

STATUS: DONE
