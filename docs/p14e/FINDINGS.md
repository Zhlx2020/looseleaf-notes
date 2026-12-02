# Phase 14e FINDINGS —— 移除页脚落款

日期:2026-12-01 · 分支:`feature/p14e` · worktree:`app-p14e`

## 做了什么

用户判定 p13a 追加的页脚落款纸条(底部「活页纸 · 把今天写下来 | 纸上有墨,就够了」)有严重布局 bug,要求完全移除。

- 删除 `src/components/chrome/site-footer.tsx`(整文件,31 行)。
- 删除 `src/app/layout.tsx` 中的 `import { SiteFooter }` 与 `<SiteFooter />` 两处引用。
- 无相关独立样式可删:该组件只用 Tailwind 类 + `Paper` 组件,不涉及任何 CSS 文件。

保留 p13a 其余成果不变:sticky 侧栏、空态 Mascot、head 里 `textureCssVars()` `<style>` 修复。

## 截图清单(docs/p14e/)

| 文件 | 内容 |
|---|---|
| footer-gone.png | 首页底部:列表结束即止,无落款纸条;仅剩左下字体选择器与右下回形针 |

> 截图与 DOM 均对 worktree 独立 dev server(`pnpm dev --port 3030`)验证,非主仓库 `:3000`(`next start`)。本 worktree 无 `.env.local`,故列表显示「纸拿不到」空态 —— 与页脚验证无关,落款渲染不依赖数据。

## 自验结果

| 验证 | 方法 | 结果 |
|---|---|---|
| 源码无残留引用 | grep `SiteFooter` / `site-footer` / 落款文案 | 0 命中(仅历史 docs) |
| 渲染 DOM 无落款 | headless Chrome `--dump-dom` 于 `:3030`,`contains("把今天写下来")` / `("纸上有墨")` / `("site-footer")` | 全 `False`(正对照「活页纸」`True`) |
| `pnpm build` | Turbopack 生产构建 | 通过,11 条路由生成成功 |
| `pnpm lint` | eslint | 0 error(3 处脚本既有 unused 警告,与本任务无关) |

STATUS: DONE
