import { listMemos } from "@/lib/memos/client";
import { decodeMeta } from "@/lib/memos/meta";
import { splitNote } from "@/lib/memos/title";
import type { AdjacentNote } from "./pager";

/**
 * 上一篇 / 下一篇(任务 E)。
 *
 * 用现有 `listMemos` 按时间倒序取顶层笔记,找到当前条目的前后条。
 * 时间线本身就是「按时间倒序」,所以「上一篇」= 列表里更靠后(更早)的一条,
 * 「下一篇」= 列表里更靠前(更新)的一条 —— 与时间线的阅读顺序一致。
 *
 * 这是渲染层的服务端 helper(放在 components/note 下),不改 `src/lib/memos/**`
 * 共享层(BRIEF「不许改」)。
 */

function titleOf(content: string): string {
  const { meta, body } = decodeMeta(content);
  void meta;
  return splitNote(body).title;
}

export interface AdjacentResult {
  prev: AdjacentNote | null;
  next: AdjacentNote | null;
}

export async function loadAdjacent(uid: string): Promise<AdjacentResult> {
  const result = await listMemos({ filter: "parent == null", pageSize: 500 });
  const memos = result.memos ?? [];

  const index = memos.findIndex((m) => {
    const id = m.name.split("/").pop() ?? "";
    return id === uid;
  });
  if (index < 0) return { prev: null, next: null };

  const toAdjacent = (m: (typeof memos)[number]): AdjacentNote => ({
    id: m.name.split("/").pop() ?? "",
    title: titleOf(m.content),
  });

  // 时间线倒序:index 越小越新。
  // 「下一篇」(在阅读顺序里更早看到、更新的那条)= index - 1
  // 「上一篇」(更早写的那条)= index + 1
  return {
    prev: index + 1 < memos.length ? toAdjacent(memos[index + 1]) : null,
    next: index > 0 ? toAdjacent(memos[index - 1]) : null,
  };
}
