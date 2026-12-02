# Phase 24 卡片形制配比 —— FINDINGS

日期:2026-12-01。分支:`feature/p24`。开发服务:`http://localhost:3029`(不合并)。

任务:把时间线卡片的 seed 混排从 Phase 19 的 70 / 20 / 10
(index / scrap / pad)改成用户指定的 **scrap 50 / pad 40 / index 10**,并检查高占比下的可读性。

---

## 1. 配比实现

`src/components/timeline-card.tsx`:

| 变体 | 比例 | Paper 形制 |
|---|---|---|
| `scrap` | 50% | `stock="slip" rules="none" edge={{top:'torn',bottom:'torn'}}` |
| `pad` | 40% | `stock="pad" rules="pad"` |
| `index` | 10% | `stock="index-card" rules="index"` |

- `bucket = (h >>> 16) % 100`;`<50 → scrap`、`<90 → pad`、`其余 → index`。
- 纯函数,输入只有 memo id;同一张卡刷新 / 翻页 / 重排后形制不变。
- `index-card.tsx` 无需变体参数,未改动。

### 关键修正:FNV-1a 高位仍不够均匀

直接把 Phase 19 的桶位改成 10/50/40 后,实测 36 条真实 id 落到
**10 scrap / 22 pad / 4 index(28 / 61 / 11)**,严重偏向 pad —— FNV-1a 在短 id 上的高位
没有想象中均匀。加一轮 **MurmurHash3 fmix32** 雪崩后,同一批 id 变为:

| 样本 | scrap | pad | index |
|---|---|---|---|
| 全部 36 条 | **18(50.0%)** | **14(38.9%)** | **4(11.1%)** |
| 随机抽 20 卡(第 1–4 页) | **10(50%)** | **8(40%)** | **2(10%)** |

> 20 卡为逐页读取当前时间线得到,恰好精确落在 50 / 40 / 10。
> 全量 36 条的 pad 差 1 条(38.9% vs 40%),是有限样本的正常波动。
>
> 稳定性:重新加载首页后逐张比对 href → variant,10/10 一致(`stable: true`)。

## 2. 回形针数量纪律(§3.3)

scrap 升到 50% 后,若张张带夹,一屏 4–5 枚回形针,超过「每屏固定件 2–3 个」。
因此回形针只给约 1/3 的 scrap 卡(`(h & 0xff) < 84`,与变体桶不相关):

- 全部 36 条:6 枚夹子 / 18 张 scrap(33%);
- 每页 5 张卡最多 2 枚;
- 夹子仍由 memo id 决定,刷新不变。

## 3. pad 横线与摘要基线

实测(CDP,`scripts/probe-phase24-pad.mjs`):

| 项 | 值 |
|---|---|
| pad 横线 pitch | 30px |
| 摘要原行高 | `1.75 × 15.68px ≈ 27.4px` |
| 原对齐 | 第 1 行线在字形盒底 +2px,第 2 行 +5px,每行漂移 2.6px |
| 修正后 | pad 摘要 `leading-[30px]` |

修正后摘要各行矩形底边与横线**逐行重合**:

```
lines:  78–98, 108–128
rules:  38, 68, 98, 128, 158, ...
```

只对 `variant === "pad"` 生效,scrap / index 仍用 `leading-[1.75]`。
375 窄屏下摘要折成十几行时,横线仍逐行对齐(见 `5-pad-top-zoom.png` 与 `4-375-narrow.png`)。

标题仍是 36.7px 行高,与 30px 横线不同频:横线落在标题字形上方约 2px 处,
但未切入笔画,视觉上就是「写在横线之间」,无需为标题改行高。

## 4. 视觉检查

- **scrap**:上下撕边、无横线;标题 / 两行摘要 / 时间 / 标签 chip 均正常,文字与撕边不打架。
- **pad**:摘要每行坐在横线上;标题、时间、chip 无重叠;tag chip 是实底小纸贴,压线不影响可读性。
- **index**:仍为 10% 点缀,红色首线 + 蓝色索引横线,与前两种形成节奏差。
- **375**:卡片被既有两栏布局压到 133px 宽(Phase 11b 起如此,非本次改动),
  三种形制的文字仍完整可读;本轮只抽查,未动布局(文件所有权不含 page / sidebar)。

## 5. 构建与运行

- `pnpm lint`:0 error(仅仓库原有 5 条 scripts warning)。
- `pnpm build`:通过(TypeScript 通过,15 个静态页生成正常)。
- 截图页 console error **0**,hydration / mismatch **0**。
- 未创建 / 删除任何笔记;统计与截图只读当前时间线。
- 开发服务:`http://localhost:3029`。

### 截图(`docs/phase24/shots/`)

| 文件 | 内容 |
|---|---|
| `1-card-stream.png` | 首页第一屏:4 scrap + 1 index,2 枚回形针 |
| `1b-three-variants.png` | 第 4 页:2 scrap + 2 pad + 1 index,三种形制同屏 |
| `2-scrap-closeup.png` | scrap 特写:撕边 + 标题 / 摘要 / 时间 |
| `3-pad-closeup.png` | pad 特写:摘要两行基线逐行压线 |
| `4-375-narrow.png` | 375 窄屏抽查 |
| `5-pad-top-zoom.png` | pad 顶部 4× 放大:横线与标题 / 摘要的关系 |
| `probe.json` | 原始量测(每页形制计数、每卡 subtitle 矩形、稳定性比对、console) |

## 6. 文件范围

改动:
- `src/components/timeline-card.tsx` —— 10/50/40 桶位、fmix32、回形针节流、pad 摘要行高。
- `scripts/shot-phase24.mjs` —— 交付截图 / 配比统计。
- `scripts/probe-phase24-pad.mjs` / `scripts/probe-phase24-pad-top.mjs` —— 横线对齐量测。
- `docs/phase24/**` —— 本文件与截图。

未改:editor、new-note-card、timeline-empty、shelf、note 页、layout、CLAUDE.md、`index-card.tsx`、vendored `ui` / `ink`。

STATUS: DONE
