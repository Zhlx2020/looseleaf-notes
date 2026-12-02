# Phase 22 FINDINGS —— 「写一张」重做为独立浮起的纸卡

日期:2026-12-01 · 分支:`feature/p22` · worktree:`app-p22` · dev server:**3027**(未合并)

用户第三次反馈:置顶的「写一张」不再是「一张独立浮起的空白卡」,而是一条**扁平纸带**,
和下方的规则纸混在一起、没有边界感。参考基准是主仓 `shots/final-1-timeline.png`。

`pnpm build` 通过;`pnpm lint` 0 error(仅 `scripts/` 里 5 条既有 warning)。
浏览器实测 11/11 检查通过,控制台 **0 error / 0 hydration 警告**。

---

## 1. 差在哪(量测 + 目视)

旧实现的几何其实已经是 88px 高(Phase 16 恢复过),所以问题不在高度,
而在**「它和下面的卡片是不是同一张纸的延续」**这组信号全部缺失:

| 信号 | 旧实现(实测) | 参考图 `final-1-timeline.png`(像素量测) | 本轮回法 |
|---|---|---|---|
| 与下方笔记卡的间距 | **20px**(只剩列表 `gap-5`) | 卡高 105px、间距 43px,间距/卡高 ≈ **0.41** | 20px gap + 卡下 `mb-4` = **36px**,比值 0.41 |
| 投影 | `--ll-shadow-card`:0 1px 1.5px 20% + 0 6px 11px -5px 24%,紧贴卡片、衰减很快 | 卡片下方约 18 CSS px 的**宽而软**的落影 | 换成 §3.11 的双层轻阴影 `0 1px 2px 8% + 0 12px 32px 10%`,衰减范围变宽 |
| hover | 上浮 2px,但**投影完全不变** | — | 上浮 2px + 投影加深(`0 2px 4px 10% + 0 18px 44px 16%`),带 120ms 过渡 |
| 卡角 | 0px,和笔记卡一样是直角 | 约 1px(近直角) | **微圆角 7/5/8/6px**(任务书要求「圆角纸卡」;这是唯一有意偏离参考图的点,理由见 §4) |
| 空白暗示 | 无 | — | 铅笔与「写一张」后加一条 2px 闪烁竖线(与空态卡片同款 `animate-pulse`) |
| 纸族 | index-card + 红色索引线 | index-card + 红色索引线 | **保持不变** —— 它就该是「这一沓的下一张」,不是另一种纸 |

结论:参考图的卡片感不是靠「换一种纸」,而是靠**同一沓纸 + 明确的间距 + 更宽的落影**;
旧实现只做了「同一沓纸」,所以读起来像纸带。本轮补齐后两者。

## 2. 怎么对齐(实现)

`src/components/new-note-card.tsx`:

- `<Link>` 加 `mb-4`:叠加列表 `gap-5`,与下方笔记卡间距 **36px**(参考图实测比例)。
- `IndexCard` 加 `ll-write-card` 类;88px 高度、20×24 内边距、24px 铅笔、「写一张」18px/600、N 键帽全部保留。
- 「写一张」后加 `<span aria-hidden class="ms-2 h-5 w-[2px] animate-pulse bg-ink" />`:
  **光标已在闪**,与 `timeline-empty.tsx` 的空态光标同款;reduced-motion 下全局规则把它压成静止实心线。

`src/app/globals.css`(新增一段,unlayered,覆盖 vendor 的 `--ll-sheet-shadow`):

```css
:root {
  --ll-write-radius: 7px 5px 8px 6px;
  --ll-shadow-write:       0 1px 2px rgb(41 39 35 / .08), 0 12px 32px rgb(41 39 35 / .10);
  --ll-shadow-write-hover: 0 2px 4px rgb(41 39 35 / .10), 0 18px 44px rgb(41 39 35 / .16);
}
.ll-write-card { --ll-sheet-radius: var(--ll-write-radius); --ll-sheet-shadow: var(--ll-shadow-write); }
.ll-write-card:hover, a:focus-visible > .ll-write-card { --ll-sheet-shadow: var(--ll-shadow-write-hover); }
.ll-write-card [data-slot="paper-rules"] { border-radius: var(--ll-write-radius); }
```

- 阴影值直接采用 CLAUDE.md §3.11 给定的双层轻阴影,色值只出现在 token 定义里,组件不硬编码颜色。
- 纸纹横线层跟着卡片一起圆角,避免线尾戳出圆角外。
- 键盘 Tab 聚焦时同样加深投影,不再只有鼠标用户能感知「这是一张可点的卡」。

## 3. 实测(dev 3027,`scripts/verify-phase22.mjs`,11/11)

| 检查 | 结果 |
|---|---|
| 卡高 ≈88px | 88px |
| 与下方笔记卡间距 ≥32px | **36px** |
| 微圆角 >0 | `7px 5px 8px 6px` |
| 双层阴影 | `rgba(41,39,35,.08) 0 1px 2px, rgba(41,39,35,.10) 0 12px 32px` |
| hover 上浮 -2px | `translate: 0px -2px` |
| hover 投影加深 | `0 2px 4px 10% / 0 18px 44px 16%` |
| hover 铅笔变强调色 | `rgb(142,136,127) → rgb(223,107,60)` |
| 光标存在且闪烁 | 2×20px,`animation: pulse 2s infinite` |
| reduced-motion 停闪 | `0.01ms / 1 次`,opacity 1(静止仍可见) |
| console error / hydration 警告 | 0 / 0 |

## 4. 视觉对照说明(见 `5-compare-ref-current.png`)

同一张图里把参考卡与当前卡缩放到**相同卡宽**叠放,逐项看:

1. **卡片边界**:参考卡四周有清晰的纸沿;当前卡圆角 + 宽落影后同样一眼是一条独立的卡,不再和下方规则纸连成一片。
2. **间距**:两者卡下到下一张卡的距离与卡高比例一致(≈0.41),当前卡不再像「一行被放大到 88px 的纸带」。
3. **投影**:参考图是宽而软的落影;当前卡把旧的紧凑 `--ll-shadow-card` 换成 §3.11 的 `0 12px 32px`,下沿外的暗带范围与参考接近。
4. **唯一有意偏离**:参考图卡角接近直角,任务书明确要求「圆角纸卡」;这里取 4–8px 的微圆角,
   既满足任务书,又把「这是单独一张卡」的信号放大。若后续认为应以参考图为准,把 `--ll-write-radius` 改成 `1px` 即可一处回退。
5. **光标**:参考图没有光标;任务书要求「空态保留光标在闪的暗示」,加在「写一张」末尾,读作输入框里等着落笔,而不是一条分隔线。
6. **纸族一致**:两张卡都保持 index-card 的红色索引线与纸纹 —— 它仍然属于这一沓,只是被「抽出」了一点。

## 5. 截图(`docs/phase22/shots/`)

| 文件 | 内容 |
|---|---|
| `1-write-card.png` | 新卡特写(静止):微圆角、双层落影、36px 间距、闪烁光标 |
| `2-write-card-hover.png` | hover 特写:上浮 2px、投影加深、铅笔变强调色 |
| `3-home.png` | 整页:新卡与下方笔记卡、侧栏、顶栏同屏,确认「这一沓的下一张」 |
| `4-write-card-reduced-motion.png` | `prefers-reduced-motion: reduce` 下光标静止仍可见 |
| `5-compare-ref-current.png` | 参考图与当前卡的等宽上下对照 |

## 6. 文件所有权自查

任务书允许范围内:

- `src/components/new-note-card.tsx` —— 间距、`ll-write-card` 类、闪烁光标
- `src/app/globals.css` —— `--ll-write-*` token、圆角、双层阴影、hover 加深、纸纹层圆角

未改:`src/components/index-card.tsx` 与 `src/app/page.tsx`(本次不需要);
也未碰 editor、render-extra、note 页、shelf、timeline-card、CLAUDE.md,以及 vendored `src/components/ui/**`、`src/lib/ink/**`。

新增验证脚本:`scripts/verify-phase22.mjs`。

STATUS: DONE
