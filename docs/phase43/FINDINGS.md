# Phase 43 FINDINGS —— 详情页图片尺寸收敛

日期:2026-12-02 · 分支:`feature/p43` · worktree:`app-p43` · dev server:3048(未合并)

## 问题

详情页宝丽来图片此前为正文列全宽:外框 688px、照片窗 660×448(4:3),
在 840px 纸面上几乎占满正文列,用户反馈「太大了」。

## 改了什么

只改 `src/components/annotation/render-extra.tsx` 的 `PolaroidFigure`
(文件所有权内),其余文件零改动:

```diff
- className="mx-auto my-6 w-full"
+ className="mx-auto my-6 w-full max-w-[26rem]"
```

- 外框收敛到 `max-w-[26rem]`(416px),`mx-auto` 保持水平居中;
- 照片窗高度仍由 `aspect-[4/3]` 派生(388×291,`max-h-[28rem]` 继续兜底,
  现在不再触发);
- 保留 `fastener="pin" fastenerTone="tomato"`、`object-cover` 裁剪、
  `ImageLightbox` 打开未裁剪原图;
- 多图堆叠间距不变(`my-6` = 24px 上下外边距)。

## 验证(真实 CDP 渲染,1440×1200 @2x)

`node scripts/seed-phase43.mjs` 建一张横图(1600×400)+ 竖图(400×1200)的笔记,
`SHOT_TAG=before|after node scripts/shot-phase43.mjs` 在改前 / 改后各量一次:

| 项 | 改前 | 改后 |
|---|---|---|
| 宝丽来外框 | **688×532** | **416×375** |
| 照片窗 | **660×448** | **388×291** |
| 图片盒 | 660×448(`object-fit: cover`) | 388×291(`object-fit: cover`) |
| 外框中心 x | 715 | 715(仍居中) |
| 两图垂直净距 | 24px | 24px(不变) |
| 正文列宽 | 688 | 688(未受影响) |

- 两张图(横图 / 竖图)改后均为 416px 外框,居中于 688px 正文列;
- 红图钉、说明文字、4:3 裁剪形态保持;
- 控制台 hydration 警告 **0 条**;改后一轮 error **0 条**。

> 改前那一轮 CDP 曾捕获 1 条 Next dev 的
> `Date.now() while prerendering` 报错(来自 `/note/[uid]` 的既有渲染路径,
> 与本文件改动无关,改后重新编译未再出现);不属于本任务范围,未处理。

## 截图

`docs/phase43/shots/`:

| 文件 | 内容 |
|---|---|
| `before-0-page.png` / `before-1-wide.png` | 改前:照片窗 660px,横图占满正文列 |
| `before-2-tall.png` | 改前:竖图同宽堆叠 |
| `after-0-page.png` | 改后整页:横图 + 竖图两张 416px 居中对齐,堆叠间距不变 |
| `after-1-wide.png` / `after-2-tall.png` | 改后两图特写(图钉 / 4:3 裁剪 / 说明保留) |

## 构建

- `pnpm build` ✅ 通过
- `pnpm lint` ✅ 0 error(5 条既有脚本未使用变量 warning,非本域文件)

## 文件所有权自查

- 改:`src/components/annotation/render-extra.tsx`
- 新增:`scripts/seed-phase43.mjs`、`scripts/shot-phase43.mjs`、本文件、截图
- 未碰:editor、canvas、polaroid、note 页、timeline、CLAUDE.md、`src/lib/ink/**`
- 验收种子笔记与临时测试图 `public/p43-*.svg` 已在验后删除

STATUS: DONE