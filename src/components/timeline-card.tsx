"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { HighlightMatches } from "@/components/shelf/shelf-search";
import { NoteMenu, type MenuItemBook } from "@/components/shelf/note-menu";
import { Fastener, Paper } from "@/components/ui/paper";
import { cn } from "@/lib/utils";
import type { TimelineNote } from "@/lib/memos/workspace";

/**
 * 卡片纸形制(Phase 24 配比:scrap 50 / pad 40 / index 10)。
 *
 * 多数换成两种「桌上的纸」,索引卡退为点缀,让列表有手作的不齐感;
 * 每种形制都与 note.id 绑定 —— 同一张卡刷新 / 翻页后形制不变(seed 思想)。
 *
 * - scrap(50%):撕边纸条(`slip` stock + 上下 torn),部分带回形针
 * - pad(40%):订单本(`pad` stock:顶部撕边 + 横线)
 * - index(10%):官方 `index-card` 纸纹 + 索引横线
 */
type CardVariant = "index" | "scrap" | "pad";

/**
 * FNV-1a + MurmurHash3 fmix32:把 memo id 映射到稳定桶位。
 * 必须是纯函数 —— 服务端与客户端算出同一个形制,否则 hydration mismatch。
 *
 * 只做 FNV-1a 时高位在短 id 上仍不够均匀:36 条真实 id 用 `(h >>> 16) % 100`
 * 实测落到 10 scrap / 22 pad / 4 index(28 / 61 / 11),严重偏向 pad。
 * 加一轮 fmix32 雪崩后同一批 id 得到 18 / 14 / 4(50 / 39 / 11)。
 */
function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function cardVariant(h: number, position?: number): CardVariant {
  // Phase 47「先整后散」(会议裁决):前 3 张强制整洁索引卡 —— 写卡也是 index 纸族,
  // 首屏读作「一沓整齐的纸,往下翻才开始乱」;撕纸 / 订单本从第 4 张起,
  // 由 id 哈希照常分配(形制仍与 id 绑定,刷新 / 翻页不变)。
  if (position !== undefined && position < 3) return "index";
  // fmix 之后 32 位已充分混合,取高位取模即可;桶位顺序不影响比例,只影响哪张卡是哪种。
  const bucket = (h >>> 16) % 100;
  if (bucket < 50) return "scrap";
  if (bucket < 90) return "pad";
  return "index";
}

/**
 * 回形针只给约三分之一的 scrap 卡。
 *
 * 风格宪法 §3.3 要求「每屏固定件(胶带/夹子/贴纸)不超过 2–3 个」;
 * scrap 占比升到 50% 后若张张带夹,一屏会出现 4–5 枚,直接越线。
 * 用同一 id 的另一段哈希位决定,稳定且与变体互不干扰。
 */
function wearsClip(h: number): boolean {
  // 用 fmix 后的低字节(与上面的高位桶不相关):36 条实测 6 枚夹子 / 18 张 scrap,
  // 每页 5 张卡最多 2 枚。
  return (h & 0xff) < 84; // ≈33%
}

const PAPER_BY_VARIANT = {
  index: { stock: "index-card", rules: "index" },
  scrap: { stock: "slip", rules: "none", edge: { top: "torn", bottom: "torn" } },
  pad: { stock: "pad", rules: "pad" },
} as const;

/**
 * 时间线上的单张索引卡。
 *
 * 三层分区(风格宪法 §3.1):
 * - 外壳层:`Paper` 的三种纸形制(索引卡 / 撕边纸条 / 订单本)—— 纸、横线、投影
 * - 批注层:本卡不用(批注属于笔记正文)
 * - 正文层:标题与摘要 —— 系统中文字体栈,行高 ≥ 1.7,**不叠任何装饰 SVG**
 *
 * 边缘(Phase 47 会议裁决「横边手作、竖边刀切」):实测 vendored
 * `src/lib/ink/paper/edges.ts` 的 `edgeSides` —— scrap 的 `edge:{top:'torn',bottom:'torn'}`
 * 只咬上下横边,未指定的左右边落 `cut`( Rough 表里 cut 振幅 ≤0.76px,亚像素级,
 * 读作刀切直线);三种变体的竖边同此,且卡片外层本来就是 `li>div.w-full` 的
 * 等宽容器 —— 竖边笔直等宽,无需再包 overflow-clip(裁了会把 SVG 阴影切出直边)。
 *
 * 投影(Phase 47 会议裁决):三栏纸统一同一档 `--ll-shadow-card`(现值 index→card /
 * slip→slip / pad→pad / 统计卡→paper 四档混用),显式 `shadow="card"` 一处定死。
 *
 * 管理动作(Phase 6):图钉(置顶)与 ⋯ 菜单。Phase 9b B1 起常驻显示、触控目标 44px ——
 * 触屏没有 hover,「hover 才显形」等于手机上无法置顶/移分册/删除。
 * 状态贴纸仍不放列表(§3.3 贴纸每屏最多一个)。
 */
export function TimelineCard({
  note,
  books,
  query,
  position,
}: {
  note: TimelineNote;
  books: MenuItemBook[];
  query: string | null;
  /** 卡片在列表中的序号(从 0 起):前 3 张强制整洁索引卡(Phase 47「先整后散」)。 */
  position?: number;
}) {
  // seed 用 memo id(CLAUDE.md §3.5):同一张卡每次刷新歪斜/折角都一致。
  const seed = `card-${note.id}`;
  const h = hashId(note.id);
  const variant = cardVariant(h, position);
  const showClip = variant === "scrap" && wearsClip(h);
  return (
    <Paper
      as="article"
      data-card-variant={variant}
      seed={seed}
      tilt={false}
      shadow="card"
      {...PAPER_BY_VARIANT[variant]}
      className={cn(
        "group/card relative isolate w-full px-5 pt-7 pb-6 sm:px-7",
        "transition-[translate] duration-(--ll-dur-hover) ease-(--ll-ease-settle)",
        "hover:translate-y-[-2px]",
      )}
    >
      {/* 回形针:夹在撕边纸条的左上角。放在卡外,避开右上角的图钉 / ⋯ 菜单。
          只给约 1/3 的 scrap 卡,避免 50% 占比下一屏夹子过多(§3.3)。 */}
      {showClip ? (
        <span className="pointer-events-none absolute -top-6 -left-3 z-(--ll-z-prop)">
          <Fastener kind="clip" seed={`${seed}:fastener`} className="rotate-6" />
        </span>
      ) : null}
      {/* 标题 + 管理动作。动作常驻,所以必须给它留位置,不能再像 hover 显形时那样浮在标题上。
          宽卡(≥sm):动作贴在标题行右侧;窄卡:动作独占一行、放在标题上方 ——
          375 视口下两栏布局里的卡只有 ~140px 宽,标题旁放不下两个 44px 的触控目标。
          用视口断点而不是容器查询:删除确认框是 fixed 且内联渲染在 NoteMenu 里,
          卡片一旦成为 container(layout containment)就会变成它的包含块。 */}
      <div className="flex items-start gap-x-2 max-sm:flex-col max-sm:items-stretch max-sm:gap-y-1">
        <h2 className="font-body min-w-0 flex-1 text-[1.35rem] leading-[1.7] font-semibold text-ink">
          <Link
            href={`/note/${note.id}`}
            // hover 墨色走 text-ink-you(Phase 9b B6,官方 tiles/pager 标题同款):比加深黑更有「活了」的感觉
            className="text-ink transition-colors hover:text-ink-you hover:underline decoration-pencil-mark underline-offset-4"
          >
            <HighlightMatches text={note.title} query={query} />
          </Link>
        </h2>
        {/* 管理动作:图钉 + ⋯ 菜单(NoteMenu 自带常驻/提满逻辑);负外边距把 44px 的触控盒
            推进卡片的留白里 —— 图钉与标题行垂直居中对齐,而行高不变 */}
        <div className="relative z-10 shrink-0 sm:-mt-1 sm:-mb-1.5 sm:-me-2 max-sm:order-first max-sm:-mt-5 max-sm:-me-2.5 max-sm:self-end max-sm:max-w-full">
          <NoteMenu
            noteId={note.id}
            pinned={note.pinned}
            spaceId={note.spaceId}
            archived={note.archived}
            books={books}
          />
        </div>
      </div>

      {/* 正文层:摘要(共享层 splitNote 已剥批注 HTML 标签)。
          pad 纸的横线 pitch 是 30px(见 ink/paper/stocks.ts),摘要行高也取 30px,
          否则每行相对横线漂移 2.6px,多行后文字会离开基线。 */}
      {note.summary ? (
        <p
          className={cn(
            "font-body relative mt-2 text-[0.98rem] text-ink-soft",
            variant === "pad" ? "leading-[30px]" : "leading-[1.75]",
          )}
        >
          <HighlightMatches text={note.summary} query={query} />
        </p>
      ) : null}

      {/* 正文层:时间戳 + 标签 */}
      <div className="relative mt-4 flex flex-wrap items-center gap-2 text-[0.8rem] text-pencil-text">
        <span className="ll-num">{note.relativeTime}</span>
        {note.pinned ? (
          <span className="rounded-full bg-sticky-yellow px-2 py-0.5 text-[0.7rem] text-ink">置顶</span>
        ) : null}
        {note.tags.slice(0, 3).map((tag) => (
          <TagLink key={tag} tag={tag} />
        ))}
      </div>
    </Paper>
  );
}

/**
 * 标签小链接:点了筛这个标签(?tag=)。
 *
 * 形态对齐官方 `dk-chip-link`(Phase 11b T3):slip 纸底 + 1.5px 铅笔内描边(inset box-shadow,
 * 不是 border)+ 不规则圆角 + hover 时 `color-mix(ll-hi 40%, slip)` 混色。
 * 尺寸保留卡片页脚的紧凑档(官方 2rem 高 / 0.9375rem 是 docs 站的密度,放进卡片会压过
 * 12px 时间戳),只对齐形态。
 */
function TagLink({ tag }: { tag: string }) {
  const params = useSearchParams();
  return (
    <Link
      href={`/?${withTag(params, tag)}`}
      className="font-body inline-flex items-center gap-1.5 rounded-[3px_8px_4px_9px/8px_3px_9px_4px] bg-slip px-2 py-0.5 text-[0.72rem] leading-[1.45] text-ink shadow-[inset_0_0_0_1.5px_var(--ll-pencil-mark),var(--ll-shadow-hair)] transition-[background-color] duration-(--ll-dur-hover) ease-(--ll-ease-out) hover:bg-[color-mix(in_srgb,var(--ll-hi)_40%,var(--ll-slip))]"
    >
      #{tag}
    </Link>
  );
}

function withTag(params: URLSearchParams, tag: string): string {
  const sp = new URLSearchParams(params.toString());
  sp.set("tag", tag);
  return sp.toString();
}
