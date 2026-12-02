import { listMemos, MemosApiError } from "@/lib/memos/client";
import { connection } from "next/server";
import { decodeMeta } from "@/lib/memos/meta";
import { splitNote } from "@/lib/memos/title";
import { stickerForMeta, stickerLabelForMeta } from "@/lib/memos/sticker-map";

/**
 * 时间线用的笔记视图模型。
 * 渲染层只吃这个,不直接碰 Memos 的原始结构。
 */
export interface TimelineNote {
  id: string;
  title: string;
  summary: string;
  /** 贴纸名(Looseleaf sticker),没有状态时为 null。 */
  sticker: string | null;
  /** 状态的中文标签,给读屏用户。 */
  statusLabel: string | null;
  /** ISO 时间串。 */
  createTime: string;
  /** 相对时间,给卡片角落的小字。 */
  relativeTime: string;
  pinned: boolean;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 相对时间。超过 7 天就显示日期。 */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const diff = now - t;
  if (diff < MINUTE) return "刚刚";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} 天前`;
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 拉时间线。服务端直接读 Memos —— PAT 不出服务端,
 * 前端拿到的只有剥掉元数据标记的正文。
 */
export async function loadTimeline(): Promise<{ notes: TimelineNote[]; error: string | null }> {
  try {
    // Date.now() 只在实际请求时读取，不在静态预渲染阶段产生不稳定值。
    await connection();
    const now = Date.now();
    const result = await listMemos({
      filter: "parent == null",
      pageSize: 50,
    });
    return {
      notes: result.memos.map((memo) => {
        const { meta, body } = decodeMeta(memo.content);
        const { title, summary } = splitNote(body);
        return {
          id: memo.name.split("/").pop() ?? "",
          title,
          summary,
          sticker: stickerForMeta(meta),
          statusLabel: stickerLabelForMeta(meta),
          createTime: memo.createTime,
          relativeTime: formatRelative(memo.createTime, now),
          pinned: memo.pinned,
        };
      }),
      error: null,
    };
  } catch (error) {
    if (error instanceof MemosApiError) {
      return { notes: [], error: error.message };
    }
    return { notes: [], error: (error as Error).message };
  }
}
