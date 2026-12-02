# Phase 13a TEXTURE-FINDINGS —— 纸纹与桌纹注入

日期:2026-12-01 · 分支:`feature/p13a` · worktree:`app-p13a` · dev:3013(未合并)

任务:`textureCssVars()`(`src/lib/ink/textures.ts:156`)从未被调用,CSS 里 `--ll-tex-*` 一直是 `none`,导致纸纹与桌纹全平。在 `src/app/layout.tsx` 注入它生成的样式。

## 根因

`globals.css:531-537` 把七个 `--ll-tex-*` 变量默认成 `none`:

```css
--ll-tex-relief: none; --ll-tex-slip: none; --ll-tex-fibre: none;
--ll-tex-cloud: none;  --ll-tex-mottle: none; --ll-tex-linen: none; --ll-tex-kraft: none;
```

而这些变量要由 `textureCssVars()` 在运行时/SSR 期写入 `:root` 才能变成真正的 `data:image/png;base64,…` 纹理。上游 Looseleaf 里这一步由组件库的 `<TextureProvider>` / 注入逻辑完成;本项目 vendor 了 ink 引擎与全部 CSS,但**没有任何地方调用 `textureCssVars()`**,所以桌纹(`--ll-tex-linen`)、纸纤维(`--ll-tex-fibre`)、纸面 relief/slip/cloud 全是 `none`,背景只剩纯色。

## 改法(仅一处文件)

`src/app/layout.tsx`:

1. 引入纯函数:`import { textureCssVars } from "@/lib/ink/textures";`
2. 在 `<html>` 内、`<body>` 前注入一个 `<style>`:

```tsx
<html lang="zh-CN" data-scroll-behavior="smooth" className={cn("h-full antialiased")}>
  <style dangerouslySetInnerHTML={{ __html: textureCssVars() }} />
  <body className="min-h-full flex flex-col">
```

`textureCssVars()` 是**服务端纯函数**——只读 `PAPER_TILES` 常量拼字符串,不碰 DOM/window,SSR 安全,产物是一句 `:root{--ll-tex-relief:url(...);…}`。用 `dangerouslySetInnerHTML` 是因为它是内联 CSS 文本而非 React children;内容全部来自仓库内 vendored 的 base64 常量,不含用户输入,无 XSS 面。

## 为什么管用(纹理消费链)

`globals.css` 里的消费点是 CSS 变量引用,注入后自动生效:

- **桌面 `ll-desk`**(`globals.css:1142-1146`):`background-image: var(--ll-desk-vignette), var(--ll-tex-linen)`。`--ll-tex-linen` 从 `none` 变成亚麻 tile,桌面出现**亚麻纹理 + 暗角**。
- **纸面 `ll-paper::before` / `.ll-face`**(`globals.css:993-999`):`background-image: …, var(--ll-tex-paper, var(--ll-tex-fibre), var(--ll-tex-relief), var(--ll-tex-cloud)), …`;而 `--ll-tex-paper` 由 `ll-tooth-*` 定义(`globals.css:1099-1112`),例如 `ll-tooth-cold` 展开为 `var(--ll-tex-fibre), var(--ll-tex-relief), var(--ll-tex-cloud)`。注入后这三个变量从 `none` 变成真实 tile,Paper 出现**纤维/纸纹纹理**,各 stock/tooth 用不同组合与 tile 尺寸(见 `beforeSize` 实测值)。

## 验证(`scripts/verify-texture.mjs`,CDP 真浏览器,dev:3013)

`getComputedStyle` 实测:

| 断言 | 注入前 | 注入后 |
|---|---|---|
| `:root --ll-tex-linen` | `none` | `url(data:image/png;base64,…)` |
| `:root --ll-tex-fibre` | `none` | `url(data:image/png;base64,…)` |
| `:root --ll-tex-relief` | `none` | `url(data:image/png;base64,…)` |
| 桌面 `.ll-desk` backgroundImage | `radial-gradient(…), none` | `radial-gradient(…), url("data:image…")`(亚麻) |
| 纸面 `.ll-paper::before` backgroundSize | `100% 100%, none…` | 如 `100% 100%, 240px 240px, 192px 192px, 720px 720px, 100% 100%` |

首页与样张两页的 `.ll-paper` 卡片/纸面 `::before` 的 `--ll-tex-paper`、`backgroundImage`、`backgroundSize` 全部展开为真实 multi-tile 组合(`ll-tooth-fine` = fibre+slip+cloud,`ll-tooth-kraft` = fibre+kraft+cloud,`ll-tooth-cold` = fibre+relief+cloud)。

截图对比(注入前后可见差异):

| 文件 | 内容 |
|---|---|
| `shots/4-home-texture.png` | 首页:桌面亚麻纹理,各卡片纸面纤维纹理(全部分册签 kraft、卡片 slip) |
| `shots/5-note-texture.png` | 样张页:桌面亚麻纹理,Paper 纸面 relief/fibre 纹理 |

`pnpm build` 通过、`pnpm lint` 通过(3 warning 全是 verify-pager/phase8 既有 unused-vars,与本次无关)。

## 文件清单

**修改**
- `src/app/layout.tsx` —— 引入 `textureCssVars` 并注入 `<style>`

**新增**
- `scripts/verify-texture.mjs`、`docs/phase13a/TEXTURE-FINDINGS.md`、`docs/phase13a/shots/4-home-texture.png`、`docs/phase13a/shots/5-note-texture.png`

**没碰**:`src/lib/ink/**`、`src/components/ui/**`(vendored)、`globals.css`、其余业务组件。

## 备注 / 给主控

- 注入的是**全量七个变量**(默认参数 `['relief','slip','fibre','cloud','mottle','linen','kraft']`),包含 4 张 base64 PNG(约 90KB+ 的 CSS 文本,见 `textures-paper.generated.ts`)。对 SSR HTML 体积有影响(首页 HTML 实测 ~574KB,主要即这些 data URI)。当前功能简单、无外网字体,先按任务书全量注入;若后续想瘦身,可只注入实际消费的 `relief/slip/fibre/cloud/linen/kraft` 六个(`mottle` 目前无消费点),甚至按桌面+纸面用到的最小集裁剪——但那是优化,非本任务范围。
- 深色桌面策略不受影响:注入的是纸/桌**纹理**,纸色 `--ll-paper` 仍恒浅色;`--ll-tex-linen` 只叠加在桌面层,深色时桌面色变深、亚麻纹理仍在,与 §3.6「纸恒浅、只桌面跟系统」一致。

STATUS: DONE
