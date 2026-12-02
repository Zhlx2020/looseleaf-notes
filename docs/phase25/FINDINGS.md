# Phase 25 FINDINGS —— 详情页 TOC 左置修复

日期:2026-12-01 · 分支:`feature/p25` · worktree:`app-p25` · dev server:**3030**(未合并)

用户反馈:宽屏详情页左侧仍然空,TOC 挂在右上。`pnpm build` 通过,`pnpm lint` 0 error
(仅 `scripts/` 里 5 条既有 warning)。浏览器实测:xl 视口 TOC 在纸左侧留白、sticky 跟随、
锚点跳转正常;1280 以下隐藏。**控制台无 TOC 相关报错。**

---

## 1. 根因(已核实)

定位被写了两遍,且叠加后无法被 tailwind-merge 消解:

| 位置 | 原值 | 方向 |
|---|---|---|
| `src/components/note/toc.tsx:91` | `absolute top-0 left-full ms-6 … w-56` | 右置 |
| `src/app/note/[uid]/page.tsx:92`(传入 `className`) | `absolute top-0 right-full me-6 … w-52` | 左置 |

tailwind-merge **不认为 `left-*` 与 `right-*` 是冲突组**,两套定位同时保留。
CSS 过约束(left + right + width 同时存在)下 `left` 胜出 → 最终右置。

## 2. 修改(只动两个文件)

1. **`src/components/note/toc.tsx`**
   - 内部定位改为左置:`absolute top-0 right-full me-6 hidden h-full w-52 xl:block`(与 p14a 意图一致)
   - 删除 `TocProps.className` —— 定位由组件独占,从接口上杜绝再次双重定位
2. **`src/app/note/[uid]/page.tsx`**
   - `<Toc>` 只传 `headings`,不再传定位 className;注释同步说明

width 取 `w-52`(208px),与此前实际生效的 `className` 宽度一致,不改变纸签尺寸。

## 3. 实测(1440×1200,xl)

笔记 `kKgjMmxb8ZfZBq4Hf8Ak5F`(3 个 H2,足以出现目录)。

```json
{
  "paper":       { "left": 331, "right": 1099, "width": 768 },
  "paperCenter": 715,
  "viewportCenter": 720,
  "toc":         { "left": 99, "right": 307, "width": 208, "top": 96 },
  "tocGap": 24,
  "tocLeftGutter": 99,
  "overflowX": -10
}
```

| 验收点 | 结果 |
|---|---|
| TOC 在纸左侧留白 | ✅ TOC 右缘 307 < 纸左缘 331,间距 24px;距视口左缘 99px |
| 正文仍居中 | ✅ 纸宽 768,中心 715 ≈ 视口中心 720(10px 滚动条差) |
| 左侧不再空荡 | ✅ 左侧 99–307px 由纸签索引填住,与右侧 341px 留白形成平衡 |
| sticky 跟随 | ✅ `scrollY=900` 后 TOC `top` 仍为 96(`top-24`),纸顶已到 −809 |
| 点击锚点 | ✅ 点「代码块」→ `#toc-c4uxl`,标题 `top=80`,URL hash 同步,当前项黄底高亮 |
| 1280 以下隐藏 | ✅ 视口 1100 时包裹层 `display:none`,纸中心 545 ≈ 视口中心 550 |
| 横向溢出 | ✅ 无(`overflowX` 为负,无滚动条) |

## 4. 截图(`docs/phase25/shots/`)

| 文件 | 内容 |
|---|---|
| `1-toc-left-xl.png` | 1440 视口详情页:纸签索引在纸左侧留白,正文居中 |
| `2-toc-sticky-scroll.png` | 向下滚动 900px 后:纸签仍贴在 `top-24`,「表格…」项黄底跟随 |
| `3-toc-anchor-click.png` | 点击「代码块」后:标题滚到顶部,目录当前项高亮,hash 已更新 |

> 截图时用注入样式隐藏了 Next dev 的 `nextjs-portal` 浮层(仅截图用,未改仓库代码)。
> dev 浮层里那条 `Date.now()` PPR 警告来自详情页既有的相对时间逻辑,与本轮 TOC 改动无关,不在本任务范围。

## 5. 文件所有权自查

改动仅限任务书允许的两个文件:

- `src/components/note/toc.tsx`
- `src/app/note/[uid]/page.tsx`

**未改**:其他源码、`src/components/ui/**`、`src/lib/ink/**`、`CLAUDE.md`、配置。
验证用的 CDP 探针在系统临时目录执行,未向仓库新增脚本。

STATUS: DONE
