import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // 这里**故意没有** experimental.serverActions.bodySizeLimit:
  // 大图(画板 PNG / 编辑器插图)已从 Server Action 改成同源 Route Handler + multipart
  // (Next 16 的 RSC 序列化扛不住超长 base64 单参数,React #441 —— 那个上限是请求体上限,
  // 救不了序列化上限)。既然已经没有 Server Action 承载大图,留着这个上限只会
  // 扩大所有 Server Action 的入口面积。
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
