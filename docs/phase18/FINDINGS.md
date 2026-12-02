# Phase 18 详情页微调 —— FINDINGS

日期:2026-12-01。分支:`feature/p18`。开发服务:`http://localhost:3023`(不合并)。

用户两条反馈:页脚「双横线看起来难受」、详情页标签样式要对齐官方。

---

## 1. 页脚双横线 → 单线

### 成因

详情页纸面底部原本有两层 `border-t`:

1. `NoteFooter`(时间 · 字数)自己的上边框 —— 目的中的那条线;
2. 紧随其后的操作区 `<div className="mt-6 border-t border-line-soft pt-4">` —— 在页脚下方
   又画一条横线,两线之间只隔了页脚一行文字,读起来就是「双横线」。

正文结束后没有其他分隔线(Phase 14a 已删掉常驻提示区),所以只有这一处叠加。

### 修法

- `NoteFooter` 保留 `border-t border-line-soft`(唯一一条);
- 操作区容器去掉 `border-t border-line-soft`,只留 `mt-6 pt-4` 的间距。
  按钮区不再有独立分隔线,视觉上归入同一段页脚区域。

### 验证(CDP 实测)

- `main article` 内所有带边框的元素只剩 `footer` 一个:`border-top 1px / border-bottom 0`;
- 页脚下方(`getBoundingClientRect().bottom` 之后)没有任何带 `border-top` 的元素;
- 截图:`shots/3-footer-single-line.png`。

---

## 2. 详情页标签 → 官方 Related 链接行

### 修法

顶部标签从「纸贴 chip」改成官方 Related 的**蓝色下划线文字链接行**:

- 去掉 slip 纸底、铅笔内描边、不规则圆角、内边距;
- 颜色 / 字重 / 下划线粗细与偏移 / hover 加深全部复用正文链接规则
  (`.ll-note-prose a` 与 `.ll-note-tags a` 写在同一条 CSS 规则里):
  - 常态 `var(--ll-link)` = `#2c4f9e`,700,下划线 1.5px,offset 0.28em,skip-ink none;
  - hover `var(--ll-link-hover)` = `#1f3b7a`,下划线 2.5px。
- 行容器 `.ll-note-tags` 用 `flex-wrap` + `gap-x-4`,多个标签横排、窄屏自动折行;
- 链接文字仍显示 `#标签`,点击仍跳 `/?tag=<label>`,筛选行为不变。

### 验证(CDP 实测)

三个标签的链接行(`#排版` / `#手绘笔记` / `#中文标签`):

| 项 | 实测 |
|---|---|
| 数量 / href | 3 条,`/?tag=%E6%8E%92%E7%89%88` 等,编码正确 |
| 常态色 | `rgb(44, 79, 158)` |
| 字重 | `700` |
| 下划线 | `underline`,1.5px,offset 4.032px |
| 底色 / 描边 | `rgba(0,0,0,0)` / `none` |
| hover 色 | `rgb(31, 59, 122)` |
| hover 划线 | 2.5px |

- 截图:`shots/1-tag-link-row.png`、`shots/2-tag-link-hover.png`。

---

## 3. 构建与运行

- `pnpm build` 通过;`pnpm lint` 0 error(仅仓库原有 3 条 scripts warning)。
- 截图页浏览器 console error **0**,hydration/mismatch 警告 **0**。
- 演示用的临时笔记(前缀 `p18-shot-`,带 3 个标签)已在脚本 `finally` 中删除,
  复核列表无残留。
- 开发服务按任务书跑在 `http://localhost:3023`。

### 截图(`docs/phase18/shots/`)

- `1-tag-link-row.png` —— 标签链接行(蓝色下划线,无纸贴底)。
- `2-tag-link-hover.png` —— 首个标签 hover(颜色加深、下划线加粗)。
- `3-footer-single-line.png` —— 页脚「时间 · 字数」上方单横线,下方无第二条线。

---

## 4. 文件范围

改动:
- `src/app/note/[uid]/page.tsx` —— 标签行改用链接样式(TagChip → TagLink);操作区去掉 `border-t`。
- `src/app/note/note.css` —— `.ll-note-tags a` 复用正文链接规则。

新增验证:`scripts/shot-phase18.mjs`(临时建笔记 → 截图/量测 → 删除)。

未改:editor、render-extra、shelf、timeline、layout、toc、CLAUDE.md、markdown 管线与 vendored UI。

STATUS: DONE
