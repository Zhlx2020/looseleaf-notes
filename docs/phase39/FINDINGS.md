# Phase 39 FINDINGS —— 图片宝丽来形制(红图钉 + 自动裁剪 + 看原图)

日期:2026-12-02 · 分支:`feature/p39` · worktree:`app-p39` · dev server:3044(未合并)

## 改了什么

只改 `src/components/annotation/render-extra.tsx`(文件所有权内),`polaroid.tsx` 与
`note-content.tsx` **零改动**。

| 项 | 改前 | 改后 |
|---|---|---|
| 图钉 | 无 | `<Polaroid fastener="pin" fastenerTone="tomato">` —— 官方 `Fastener` 的 pin 形制,顶部居中,颜色 `--ll-tomato`(`#e8483a`,红) |
| 照片适配 | `object-contain`(留纸底空白) | `object-cover`(裁剪铺满 4:3 照片窗,超长图取中);保留 `aspect-[4/3]` 与 `max-h-[28rem]` 上限 |
| 点击看原图 | `ImageLightbox` 已传原始 `src` | 核对无需修改:遮罩内 `object-contain` 展示**未裁剪原图**(竖图上下两端完整可见) |

> 任务书写的是 `fastenerTone="Accent"`;`Accent` 在源码里是联合类型
> (`tomato | tangerine | ...`),实际取值用 `"tomato"`(红色)。pin 默认色本来就是
> tomato,这里显式写出,避免依赖默认值。
>
> 可选加分「用创建日期给 `PolaroidImage` 的 `date`」**未做**:日期在
> `src/app/note/[uid]/page.tsx` 的 `memo.createTime` 上,把日期传进 `NoteContent`
> 必须改该页,而任务书不允许碰 note 页。按「若拿不到日期则不加」处理。

## 验证(真实 CDP 渲染,非推理)

`node scripts/shot-phase39.mjs`(dev 3044,种子笔记:竖图 400×1200 + 横图 1600×400):

- **红图钉**:2 个宝丽来各 1 枚 `[data-slot="fastener"][data-kind="pin"]`;pin 内
  `fill="var(--ll-tomato)"` 计算值 `rgb(232, 72, 58)`;水平居中于纸面(中心 x≈713)。
- **裁剪铺满**:两张图 `object-fit: cover`;照片窗 `660×448`(4:3,`max-h 448px`),
  图片盒与照片窗完全重合 `660×448` → 无留白、无溢出。竖图自然尺寸 400×1200,
  页面里只剩中段(红/青上下色带被裁掉);横图 1600×400 两侧被裁。
- **lightbox 原图**:点开竖图后 `role="dialog"` 内 `img` 的 `src` 仍为原始
  `/p39-tall.svg`,`naturalWidth/Height = 400×1200`(未裁剪),`object-fit: contain`,
  截图里红顶带与青底带完整可见;Esc 关闭正常。
- 控制台 **0 error / 0 hydration 警告**。

`pnpm build` 通过;`pnpm lint` 0 error(仅 5 条既有脚本 warning,非本域文件)。

## 截图

`docs/phase39/shots/`:

| 文件 | 内容 |
|---|---|
| `0-page.png` / `1-polaroid-tall.png` | 页面顶部:两张宝丽来,顶部红图钉;竖图已裁剪(红/青色带不可见) |
| `2-polaroid-wide.png` | 横图宝丽来:红图钉 + cover 铺满 4:3 |
| `3-lightbox-tall.png` | 点开竖图:遮罩内 `object-contain` 展示完整原图(红顶带 + 青底带) |

## 文件所有权自查

- 改:`src/components/annotation/render-extra.tsx`
- 新增:`scripts/shot-phase39.mjs`(截图/量测)、本文件、截图
- 未碰:editor、canvas、annotation-mark、shelf、note 页、timeline、CLAUDE.md、
  `src/components/ui/polaroid.tsx`、`src/lib/ink/**`
- 验收种子笔记与临时测试图(`public/p39-*.svg`)已在验后删除

STATUS: DONE
