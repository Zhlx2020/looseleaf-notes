import { NextResponse } from "next/server";
import { listMemos } from "@/lib/memos/client";

/**
 * BFF:常用标签 Top N(编辑器 # 补全 + 侧栏折叠区共用)。
 * Memos 没有标签聚合端点,拉最近一页统计(官方 Web 同款做法)。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 10)));

  try {
    const result = await listMemos({ filter: "parent == null", pageSize: 200 });
    const tally = new Map<string, number>();
    for (const memo of result.memos) {
      for (const tag of memo.tags ?? []) {
        const t = tag.replace(/^#/, "").trim();
        if (!t) continue;
        tally.set(t, (tally.get(t) ?? 0) + 1);
      }
    }
    const tags = [...tally.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
    return NextResponse.json({ tags });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
