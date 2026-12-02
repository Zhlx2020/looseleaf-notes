# Phase 14d —— 手写字体接线(用户可自选)

## 结论摘要

- 正文/标题/预览/编辑器/时间线卡片,**默认系统字体**,用户可在左下角「字体」控件切到**霞鹜文楷 LXGW WenKai**,选择持久化到 `localStorage`。
- 切换即刻全局生效:详情页、编辑器、预览三处一致(同一 CSS 变量覆盖,不存在遗漏)。
- **按需加载**:默认页面 0 个文楷 woff2 请求;切到文楷后才注入 3 份 css,浏览器按 `unicode-range` 只下载命中的子集(实测一条笔记约 20 个子集 / ~1MB,而非全量 19.8MB)。

## 实现方式

| 文件 | 改动 |
|---|---|
| `src/components/chrome/font-picker.tsx` | 新增。左下角手绘纸签样式的「字体」切换(系统/文楷),走 `useSyncExternalStore` 读 localStorage,`ensureFontLinks()` 按需注入 `<link data-font-css>`,切换时同步 `<html data-font>` |
| `src/app/layout.tsx` | 挂载 `<FontPicker />`;新增 before-paint 内联脚本,hydration 前把持久化偏好同步成 `<html data-font="wenkai">`(避免文楷用户刷新闪回系统字) |
| `src/app/globals.css` | 新增 `[data-font="wenkai"] { --font-ui-stack: "LXGW WenKai", ... }`。正文/标题/预览/编辑器(note.css / editor.css / `.font-body` / `--font-sans` / 各组件 inline `fontFamily`)全部走 `var(--font-ui-stack)`,一处覆盖全局生效 |
| `public/fonts/lxgw-wenkai/**` | 已在 worktree(3 css + 405 子集 woff2,主控核对 0 缺失)。未动 |

**关键设计**:本仓库所有中文字面早已收敛到 `--font-ui-stack` 这一个变量(风格宪法 §3.2 正文系统字体栈的落地)。因此「切换字体」= 覆盖这一个变量,零散点编辑。`[data-font="wenkai"]` 是 unlayered 规则,优先级高于 `@theme` 生成的 `:root` 层,覆盖稳定。

## 22MB 按需加载策略(任务 4)

1. 文楷三份 css **不进** `globals.css` 的 `@import`,否则默认页就全量拉取。
2. 切到文楷时 `FontPicker` 动态注入 3 个 `<link rel=stylesheet data-font-css>`。
3. css 内每个 `@font-face` 都带 `unicode-range`,浏览器**只下载命中的子集**(实测一条含中文/批注/表格/任务/图片的笔记约 20 个 woff2,~1MB)。
4. 切回系统字时移除这些 `<link>`,偏好写回 `system`。

> 其余 385 个未命中子集不会下载;只有用户笔记里真实出现对应字符时才按需补齐。这就是「22MB 不一次性灌给默认页」的落地。

## 实测证据(CDP 无头 Chrome + 生产构建 `pnpm start`)

| 断言 | 结果 |
|---|---|
| 字体控件存在(系统/文楷两键),默认选「系统」 | ✅ |
| 默认无 `data-font`,标题/正文是系统字体栈 | ✅ |
| 点「文楷」→ `html[data-font=wenkai]` + localStorage=`wenkai` | ✅ |
| 详情页标题、正文 `font-family` 均切到 LXGW WenKai | ✅ |
| `document.fonts.check('16px "LXGW WenKai"')` = true | ✅ |
| 注入 3 份文楷 css | ✅ |
| 刷新后仍文楷(before-paint 引导) | ✅ |
| 切回系统 → `data-font` 移除、css 卸载、字体还原 | ✅ |
| 编辑器页三处一致(textarea / 控件态 / html 属性) | ✅ |
| 默认页文楷 woff2 请求数 = 0 | ✅ |
| 切文楷后仅下载命中 unicode-range 的子集(20 个,~1MB) | ✅ |

全套 17/17 通过。截图见 `docs/phase14d/shots/`:
- `1-detail-system.png` / `2-detail-wenkai.png` —— 详情页系统字 vs 文楷
- `3-editor-wenkai.png` / `4-editor-system.png` —— 编辑器文楷 vs 系统字

## 已知无关项(非本阶段引入,未改)

- `layout.tsx` 既有 `<style dangerouslySetInnerHTML={{__html: textureCssVars()}}>` 直接作为 `<html>` 子节点,dev 模式会产生「`<style>` cannot be a child of `<html>`」hydration 警告与左下角 issues 徽章(遮挡了本阶段的左下角控件)。这是 `textureCssVars` 既有写法,**不在本阶段文件所有权内**,故未动;生产构建无此警告。若后续要修,应把该 style 挪进 `<head>`。
  - **已修复(2026-12-01)**:`feature/p13a` 补丁已把该 `<style>` 挪进 `<head>`,并实测 dev 无 hydration 警告。见 `docs/phase13a/FINDINGS-followup.md` ⑤。

STATUS: DONE
