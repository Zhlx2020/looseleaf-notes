import { downloadAttachment, MemosApiError } from "@/lib/memos/client";

/** 同源附件代理：PAT 只用于服务端向 Memos 取流，不进入浏览器响应。 */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/file/attachments/[uid]">,
) {
  const { uid } = await ctx.params;
  if (!/^[\w-]+$/.test(uid)) {
    return new Response("附件不存在", { status: 404 });
  }

  try {
    const upstream = await downloadAttachment(uid);
    if (!upstream.ok) {
      return new Response(upstream.status === 404 ? "附件不存在" : "附件读取失败", {
        status: upstream.status === 404 ? 404 : 502,
      });
    }

    const headers = new Headers({
      "Cache-Control": "private, max-age=3600",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of ["Content-Type", "Content-Disposition"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: 200, headers });
  } catch (error) {
    if (!(error instanceof MemosApiError)) console.error("附件代理失败", error);
    return new Response("附件暂时不可用", { status: 502 });
  }
}
