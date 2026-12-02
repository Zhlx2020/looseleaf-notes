"use client";

import { IndexCard } from "@/components/index-card";

/**
 * 加载态 —— 几张还没有写字的索引卡。
 *
 * 骨架屏也走外壳层(纸 + 索引线),但内容位置不叠任何装饰 SVG。
 */
export function TimelineSkeleton() {
  return (
    <div className="min-h-0 flex-1 px-4 pb-10 sm:px-8 md:overflow-y-auto">
      <ul className="mx-auto flex max-w-3xl flex-col gap-7 pt-4 pb-6" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex justify-center">
            <div className="w-full max-w-xl">
              <IndexCard seed={`skeleton-${i}`} className="px-5 pt-7 pb-6 sm:px-7">
                <div className="h-6 w-2/3 rounded-sm bg-pencil-mark/25" />
                <div className="mt-3 h-4 w-full rounded-sm bg-pencil-mark/15" />
                <div className="mt-2 h-4 w-4/5 rounded-sm bg-pencil-mark/15" />
                <div className="mt-5 h-3 w-20 rounded-sm bg-pencil-mark/12" />
              </IndexCard>
            </div>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">
        正在读取时间线…
      </p>
    </div>
  );
}
