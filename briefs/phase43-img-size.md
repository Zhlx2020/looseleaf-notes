# 任务书:Phase 43 图片尺寸收敛(用户:太大了)
你是 p43。用户报详情页图片过大(现在满列宽 4:3≈660×500+纸框)。
## 修法
src/components/annotation/render-extra.tsx 的 PolaroidFigure:
- 外层 Polaroid 由 `w-full` 改为合理上限:`w-full max-w-[26rem]`(416px)居中(mx-auto 已有);高度仍由 aspect-[4/3] 派生,天然 ≤312px 照片区
- 保留 fastener="pin" fastenerTone="tomato"、object-cover 裁剪、ImageLightbox 原图
- 多图堆叠间距不变
## 文件所有权
只许改:src/components/annotation/render-extra.tsx。
不许碰:其他一切。
## 交付
分支 feature/p43;build/lint;截图 docs/phase43/shots/(改前 660px/改后 416px 对比、多图堆叠);FINDINGS;STATUS: DONE;dev 3048;不合并
