import type { MemosSpace, ListMemosResponse } from "./types";
import { call } from "./client";

/**
 * 分册(Memos Space)服务端操作。
 *
 * 实测契约(probe-phase6.py / probe-phase6b.py):
 * - POST /api/spaces body = { title } -> 完整 space 对象
 * - PATCH /api/spaces/<uuid>?updateMask=title body = { name, title }
 * - DELETE /api/spaces/<uuid> —— **不级联删笔记**;笔记的 space 指向已删分册时
 *   会从该分册视图消失。删除分册前应先把笔记移到散页(见 moveNotesToLoose)。
 */

export function listSpaces() {
  return call<{ spaces: MemosSpace[]; nextPageToken: string }>("GET", "/api/spaces");
}

export function createSpace(title: string) {
  return call<MemosSpace>("POST", "/api/spaces", { body: { title } });
}

export function updateSpace(id: string, title: string) {
  return call<MemosSpace>("PATCH", `/api/spaces/${encodeURIComponent(id)}`, {
    query: { updateMask: "title" },
    body: { name: `spaces/${id}`, title },
  });
}

export function deleteSpace(id: string) {
  return call<null>("DELETE", `/api/spaces/${encodeURIComponent(id)}`);
}

/**
 * 删除分册前把里面的笔记全部移到散页(PATCH updateMask=space,body space="" )。
 * 返回被移动的笔记数。分批拉取,防漏页。
 */
export async function moveNotesToLoose(id: string): Promise<number> {
  const spaceName = `spaces/${id}`;
  let moved = 0;
  let pageToken: string | undefined;
  do {
    const result = await call<ListMemosResponse>("GET", "/api/memos", {
      query: {
        filter: `parent == null && space == '${spaceName}'`,
        pageSize: "50",
        pageToken,
      },
    });
    for (const memo of result.memos) {
      const memoId = memo.name.split("/").pop() ?? "";
      if (!memoId) continue;
      // visibility=SPACE 的笔记移出分册时要一并改回 PRIVATE,
      // 否则 Memos 报 400 "SPACE visibility requires a space"(实测)
      const wasSpaceVisibility = memo.visibility === "SPACE";
      await call<unknown>("PATCH", `/api/memos/${encodeURIComponent(memoId)}`, {
        query: { updateMask: wasSpaceVisibility ? "space,visibility" : "space" },
        body: {
          name: memo.name,
          space: "",
          ...(wasSpaceVisibility ? { visibility: "PRIVATE" } : {}),
        },
      });
      moved++;
    }
    pageToken = result.nextPageToken || undefined;
  } while (pageToken);
  return moved;
}
