"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Kbd } from "@/components/chrome/kbd";
import { Icon } from "@/components/ui/icon";
import { Typewriter } from "@/components/ui/typewriter";
import { IndexCard } from "@/components/index-card";

/**
 * 新建入口 —— 时间线置顶的一张空白卡(不是悬浮按钮)。
 *
 * 规格(CLAUDE.md §3.11 / 第二轮会议 layout-spec):高 **88px**、内边距 20×24px、
 * 左侧 24px 手绘铅笔、「写一张」18px/600、右侧快捷键提示「N」(统一 Kbd 键帽)。
 * 整卡可点。hover 上移 2px、铅笔变强调色。不随滚动吸顶。
 *
 * Phase 15:当前处在分册视图时,把分册上下文带给编辑器(?space=spaces/<uuid>),
 * 让新笔记创建时就落在该分册;全部 / 散页 / 归档维持原样(不带 space)。
 * Phase 16:空白卡恢复为定版的 88px 卡面(此前 `py-5` 撑出的 70px 让整卡像一条
 * 带红线的工具条)。N 徽标用全站统一 `Kbd` 键帽。
 *
 * Phase 22(用户三次反馈「像扁平纸带」):让它重新成为一张**独立浮起的纸卡**。
 * - `ll-write-card`(globals.css)给微圆角 + §3.11 的双层轻阴影,hover 时阴影加深;
 * - `mb-4` 叠加列表的 20px gap = 与下方笔记卡 36px 间距(参考图实测值),不再和
 *   下方的规则纸连成一片;
 * - 铅笔旁留一条竖线 = 「光标已在闪」,空卡在等人写第一句。
 * 纸族仍是 index-card:它就该是「这一沓的下一张」,而不是另一个物种。
 *
 * Phase 48(用户报「侧栏闪」):实测定位到本卡的 Typewriter 光标
 * `ll-caret 1.1s steps(1) infinite` —— 桌面常显,恰好和侧栏在同一行,
 * 被读成侧栏在闪。所有装饰性无限动画一律改静态:光标 `cursor={false}`,
 * 窄屏竖线去掉 `animate-pulse`。卡片自身不再有任何持续动画(§3.3 反面清单)。
 */
export function NewNoteCard() {
  const params = useSearchParams();
  const view = params.get("view") ?? "";
  const isBook = view !== "" && view !== "all" && view !== "loose" && view !== "archive";
  const href = isBook
    ? `/note/new?sample=1&space=${encodeURIComponent(`spaces/${view}`)}`
    : "/note/new?sample=1";
  return (
    <Link href={href} className="group block mb-4" aria-label="写一张新笔记">
      <IndexCard
        seed="new-note-card"
        className="ll-write-card relative flex h-[88px] w-full items-center px-6 py-5 transition-[translate] duration-(--ll-dur-hover) ease-(--ll-ease-settle) hover:translate-y-[-2px]"
      >
        {/* 左侧 24px 手绘铅笔,hover 变强调色 */}
        <Icon
          name="pencil"
          size={24}
          className="shrink-0 text-pencil-mark transition-colors group-hover:text-[color:var(--ll-marker)]"
        />
        {/* 中间「写一张」 */}
        <span className="font-body ms-4 text-[18px] font-semibold text-ink">
          写一张
        </span>
        {/* 「写一张」末尾一条静止竖线,像落笔前搁着的笔。Phase 48:去掉
            `animate-pulse`(此前是无限闪动,被读成侧栏在闪)。窄屏没有空间
            放提示文字,只保留这条静态线。 */}
        <span aria-hidden="true" className="ms-2 inline-block h-5 w-[2px] shrink-0 bg-ink sm:hidden" />
        {/* Phase 38:宽屏用官方 Typewriter 打一行轻提示,替代静态竖线。
            中文按 grapheme 逐字;字体压回系统中文字体栈(§3.1 标题/正文不手绘)。
            Phase 48:`cursor={false}` 关掉自带光标的 1.1s 无限闪烁 —— 打字本身
            只在挂载后跑一次,静下来后就是一行静态提示文字。 */}
        <span
          aria-hidden="true"
          className="ms-3 hidden min-w-0 items-center text-[13px] font-normal text-ink-muted sm:inline-flex"
        >
          <Typewriter
            text="从今天卡住我的一件事写起…"
            speed={18}
            delay={700}
            cursor={false}
            seed="new-note-hint"
            style={{ fontFamily: "var(--font-ui-stack)", lineHeight: 1.4 }}
          />
        </span>
        {/* 右侧快捷键提示:与顶部搜索的 Ctrl K 同一款手绘键帽 */}
        <Kbd className="ms-auto hidden sm:inline-flex" aria-hidden="true">
          N
        </Kbd>
      </IndexCard>
    </Link>
  );
}
