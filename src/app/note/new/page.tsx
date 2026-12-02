import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Editor } from "@/components/note/editor";
import { getSession } from "@/lib/auth/session";

import "../note.css";
import "../editor.css";

export const metadata: Metadata = {
  title: "写一张 —— 活页纸",
};

/**
 * 新建与编辑笔记编辑器。
 *
 * 编辑器是纯客户端组件;`?sample=1` 的示例预填与 `?edit=<uid>` 的已有笔记
 * 加载由 Editor 在客户端读取查询参数决定,Suspense 满足 Next 16 预渲染约束。
 *
 * Phase 17:写操作需要登录。首页「写一张」和详情页「编辑」都走这里,
 * 未登录时直接带去登录页并保留原查询参数(例如分册上下文 `space=`)。
 */
export default function NewNotePage({ searchParams }: PageProps<"/note/new">) {
  return (
    <Suspense>
      <NewNoteGate searchParams={searchParams} />
    </Suspense>
  );
}

async function NewNoteGate({
  searchParams,
}: {
  searchParams: PageProps<"/note/new">["searchParams"];
}) {
  // cookies() 在 cacheComponents 下必须在 Suspense 内读取 —— 外层已经包好。
  const session = await getSession();
  if (!session) {
    const resolved = await searchParams;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(resolved)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === "string") params.set(key, first);
    }
    const query = params.toString();
    redirect(
      `/signin?next=${encodeURIComponent(`/note/new${query ? `?${query}` : ""}`)}`,
    );
  }
  return <Editor autofocus />;
}
