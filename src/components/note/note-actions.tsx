"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { OPEN_STICKER_PICKER_EVENT } from "@/components/shelf/note-menu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Sticker } from "@/components/ui/sticker";
import {
  StickerPicker,
  StickerPickerContent,
  StickerPickerTrigger,
  type StickerPickerItem,
} from "@/components/ui/sticker-picker";
import { stickerCatalog } from "@/lib/ink/recipes/sticker-ink";
import { downloadNoteHtml, printNotePdf } from "@/lib/note-export";
import { cn } from "@/lib/utils";
import { downloadShareImage, shareNoteImage } from "@/lib/share";

/**
 * 笔记页的操作区 —— 分享图(集成 Phase 4 的交付,BRIEF 任务 1)。
 *
 * Phase 29:详情页**移除「画一笔」入口**。NoteCanvas 保存时会把画板引用
 * (`![画板]…`)追加进正文 —— 任何读者在详情页画一笔都会改写别人的笔记。
 * 画板只在编辑器工具栏使用(写自己的内容时插图入正文),组件本身保留。
 *
 * - 分享图:把当前笔记渲染成 PNG 并下载(shareNoteImage,浏览器里跑)
 *
 * 样式约束:这里**不叠加贴纸和胶带**;按钮走 Looseleaf Button 的外壳手绘,
 * 文字用系统字体栈(正文层)。
 */

interface NoteActionsProps {
  noteId: string;
  content: string;
  createTime: string;
}

export function NoteActions({ noteId, content, createTime }: NoteActionsProps) {
  const [sharing, setSharing] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);

  const onShare = async () => {
    setSharing(true);
    setExportError(null);
    try {
      const blob = await shareNoteImage({ content, createTime, id: noteId });
      downloadShareImage(blob, `note-${noteId}.png`);
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setSharing(false);
    }
  };

  /** 只取当前可见的 article：顶栏 / 侧栏 / 评论 / 操作按钮都不在节点里。 */
  const currentArticle = () => document.querySelector<HTMLElement>("article[data-slot='paper']");

  const onExportHtml = async () => {
    setExportError(null);
    const article = currentArticle();
    if (!article) return;
    try {
      await downloadNoteHtml(article, noteId);
    } catch (e) {
      setExportError((e as Error).message);
    }
  };

  const onExportPdf = async () => {
    setExportError(null);
    const article = currentArticle();
    if (!article) return;
    try {
      await printNotePdf(article, noteId);
    } catch (e) {
      setExportError((e as Error).message);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        style={{ fontFamily: "var(--font-ui-stack)" }}
        seed={`share-${noteId}`}
        onClick={onShare}
        disabled={sharing}
      >
        <Icon name="share" size={15} />
        {sharing ? "生成中…" : "分享图"}
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        style={{ fontFamily: "var(--font-ui-stack)" }}
        seed={`export-html-${noteId}`}
        aria-label="导出 HTML"
        title="导出 HTML"
        onClick={() => void onExportHtml()}
      >
        <Icon name="download" size={15} />
        导出 HTML
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        style={{ fontFamily: "var(--font-ui-stack)" }}
        seed={`export-pdf-${noteId}`}
        aria-label="导出 PDF"
        title="导出 PDF"
        onClick={() => void onExportPdf()}
      >
        <Icon name="file-text" size={15} />
        导出 PDF
      </Button>

      {exportError ? (
        <span className="font-body text-xs text-red" role="alert">
          {exportError}
        </span>
      ) : null}
    </div>
  );
}

/* ---------- 详情页贴纸:官方 sticker-picker + 完整 Looseleaf 贴纸目录 ---------- */

/**
 * 官方 sticker-picker 只能渲染「真实存在的 Looseleaf 贴纸」,而 picker 本身
 * 就带完整目录(`stickerCatalog()` —— 96 枚官方贴纸,按 7 个分类分组)。
 * 所以这里直接把**整个官方目录**交给 picker,不再做「12 个语义状态 → 贴纸」的窄映射:
 * 存进 meta 的是官方贴纸名(meta.stickerName),渲染时直接用这个名。
 *
 * 「无贴纸」没有对应的 Looseleaf 贴纸,借剪刀(剪掉 = 移除)作视觉符号,
 * label 仍显示为「无贴纸」,选中时清掉 meta 的贴纸字段。
 * 代价:剪刀这一枚被「移除」占位,不再单独可选(与上线前的既有约定一致)。
 */
const NONE_STICKER = "scissors";

/** 唯一标记:picker 会把自定义 tags 合并进条目,用它把「无贴纸」与真正的剪刀区分开。 */
const NONE_TAG = "ll-none";

const NONE_ITEM = {
  name: NONE_STICKER,
  label: "无贴纸",
  category: "笔记状态",
  tags: [NONE_TAG, "none", "clear", "remove", "无贴纸", "移除"],
};

/** 官方 7 个分类的中文名(上游是英文;本项目是中文界面,只翻标签,不动组件)。 */
const CATEGORY_LABELS: Record<string, string> = {
  statusPointers: "状态与指针",
  spaceWeather: "太空与天气",
  foodDrink: "食物与饮品",
  officeDesk: "办公与桌面",
  natureAnimals: "自然与动物",
  facesCelebrate: "表情与庆祝",
  badgesStamps: "徽章与印章",
};

/**
 * 传给 picker 的目录:「无贴纸」 + 官方完整目录(去掉被「无贴纸」占用的剪刀)。
 * 分类名换成中文,分类条因此是「全部 | 笔记状态 | 状态与指针 | …」。
 */
const PICKER_ITEMS = [
  NONE_ITEM,
  ...stickerCatalog()
    .filter((entry) => entry.name !== NONE_STICKER)
    .map((entry) => ({
      name: entry.name,
      label: entry.label,
      category: CATEGORY_LABELS[entry.category] ?? entry.category,
      tags: [...entry.tags],
    })),
];

interface NoteStatusStickerProps {
  noteId: string;
  /** 当前贴纸的官方贴纸名(服务端已把旧语义状态翻成贴纸名);null = 无贴纸。 */
  stickerName?: string | null;
  /** 当前贴纸的可读名(读屏 / title)。 */
  stickerLabel?: string | null;
  /** 仅作者本人或 ADMIN 可改;服务端判定后传入。 */
  canManage: boolean;
  className?: string;
}

/**
 * 右上角状态贴纸 —— 只读时和以前一样只是装饰;有权限时贴纸本身是按钮,
 * 点开官方 sticker-picker 换贴纸。⋯ 菜单里的「贴一张 / 更换贴纸」通过
 * `OPEN_STICKER_PICKER_EVENT` 打开同一个 picker(窄屏贴纸隐藏时的等价入口)。
 *
 * 保存走 BFF 的 `PATCH /api/memos/<id>` + `{ meta }`:
 * meta 的字段所有权是「传了才改,传空串 = 清除」(见 BFF 的 meta 分支),
 * 所以这里只发要改的两个字段,其余 meta 字段(pinned 等)原样保留。
 */
export function NoteStatusSticker({ noteId, stickerName, stickerLabel, canManage, className }: NoteStatusStickerProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!canManage) return;
    const openPicker = () => setOpen(true);
    window.addEventListener(OPEN_STICKER_PICKER_EVENT, openPicker);
    return () => window.removeEventListener(OPEN_STICKER_PICKER_EVENT, openPicker);
  }, [canManage]);

  const save = React.useCallback(
    async (next: string | null) => {
      if (saving) return;
      setSaving(true);
      setError(null);
      try {
        const res = await fetch(`/api/memos/${noteId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          // stickerName = 选中的官方贴纸名;sticker = 旧语义状态字段,一并清掉
          //(两个字段不会同时生效:stickerForMeta 里 stickerName 优先)。
          // 空串表示「清除这个字段」,没出现的字段(pinned 等)原样保留。
          body: JSON.stringify({ meta: { stickerName: next ?? "", sticker: "" } }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "贴纸保存失败");
        setOpen(false);
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setSaving(false);
      }
    },
    [noteId, router, saving],
  );

  const choose = (item: StickerPickerItem) => {
    void save(item.tags.includes(NONE_TAG) ? null : item.name);
  };

  // 只读:保持原来的纯展示形态(手绘贴纸,不可点),不渲染按钮/弹层。
  if (!canManage) {
    if (!stickerName) return null;
    return (
      <div className={cn("absolute -top-6 -right-3 z-(--ll-z-prop)", className)}>
        <span className="hidden xl:block" title="仅作者或管理员可以修改状态贴纸">
          <Sticker name={stickerName} size={62} seed={`note-${noteId}-sticker`} label={stickerLabel ?? undefined} />
        </span>
      </div>
    );
  }

  return (
    <div className={cn("absolute -top-6 -right-3 z-(--ll-z-prop)", className)}>
      <StickerPicker
        open={open}
        onOpenChange={setOpen}
        onSelect={choose}
        value={stickerName ?? NONE_STICKER}
        stickers={PICKER_ITEMS}
      >
        <StickerPickerTrigger asChild>
          <button
            type="button"
            aria-label={stickerLabel ? `贴纸:${stickerLabel},点击更换` : "贴一张贴纸"}
            aria-busy={saving || undefined}
            title={stickerLabel ? "点击更换贴纸" : "贴一张贴纸"}
            className={cn(
              "block rounded-md transition-[opacity,translate] duration-(--ll-dur-hover) ease-(--ll-ease-out)",
              // 贴纸只在宽屏显示(§3.3 数量纪律)。窄屏 / 无贴纸时触发器保持
              // visibility:hidden —— 不可见、不可点、**也不进 Tab 顺序**,
              // 只作为 Radix 的定位锚点(rect 仍是贴纸所在位置);入口交给 ⋯ 菜单,
              // 键盘用户同样能从菜单进入 picker。
              stickerName ? "invisible xl:visible xl:cursor-pointer xl:hover:-translate-y-0.5" : "invisible",
              saving && "pointer-events-none opacity-60",
            )}
          >
            {stickerName ? (
              <Sticker name={stickerName} size={62} seed={`note-${noteId}-sticker`} label={stickerLabel ?? undefined} />
            ) : null}
          </button>
        </StickerPickerTrigger>
        {/* 官方默认 5 列在这里不好用:印章系列(stamp-*)按原生 160×56 渲染、不吃 size
            参数,5 列会横向互相压叠(实测)。改为 3 列 + 把格子里的 svg 按格宽等比缩小
            (max-w-full / h-auto)。官方组件的列表区固定 max-h-64(256px),96 枚贴纸
            要滚很久 —— 经 className 放宽,并按视口高度封顶,矮屏下仍可滚动。
            搜索框(官方自带)按名称 / 标签过滤,分类条按 7 个官方分类过滤。 */}
        <StickerPickerContent
          columns={4}
          size={44}
          align="end"
          placeholder="搜索贴纸…"
          className={[
            "[&_[data-slot=sticker-picker-list]]:max-h-[min(22rem,calc(100dvh-16rem))]",
            "[&_[data-slot=sticker-picker-option]_svg]:h-auto",
            "[&_[data-slot=sticker-picker-option]_svg]:max-w-full",
          ].join(" ")}
        />
      </StickerPicker>
      {error ? (
        <p
          role="alert"
          className="font-body absolute end-0 top-full mt-2 w-56 rounded-sm border border-line-soft bg-slip px-2.5 py-1.5 text-xs leading-5 text-red shadow-sm"
        >
          贴纸保存失败:{error}
        </p>
      ) : null}
    </div>
  );
}
