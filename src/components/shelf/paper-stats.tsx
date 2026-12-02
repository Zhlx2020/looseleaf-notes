import { BarChart, DonutChart } from "@/components/ui/chart";
import { Doodle } from "@/components/ui/doodle";
import { Paper } from "@/components/ui/paper";
import { Separator } from "@/components/ui/separator";
import { STATS_MAX_NOTES, type NoteStats } from "@/lib/memos/workspace";

/**
 * 首页右栏纸张统计卡(Phase 42)—— 官方 chart 子系统的第一个落点。
 *
 * 口径(主控定版,见 workspace.ts loadNoteStats 注释):只展示**可从笔记本身
 * 推算**的真实数据 —— 总笔记数 / 总字数 / 近 14 天每日新增 / 分册分布。
 * 不做浏览量、点击量(没有埋点,编不出来)。卡上标题是「笔记动态」。
 *
 * 布局:对称于左侧纸签栏的 sticky 右栏(xl 起显示,<1280 隐藏);数据由
 * page.tsx 服务端聚合传入,本组件只负责画。空数据 / Memos 不可用都有优雅降级。
 *
 * 风格(宪法 §3):标题与数字是正文层 —— 系统字体栈 + ll-num,不手绘;
 * 手绘感来自 Paper 纸面、官方 chart 的 ink 笔迹与空状态涂鸦。
 * Phase 47 构图裁决:顶部 masking 胶带去掉(装饰预算全屏 2 件:左纸板长尾夹 +
 * 桌面回形针;且它迫使 pt-8,是三栏顶线对不齐的直接元凶),投影与三栏纸统一
 * 为同一档 `--ll-shadow-card`。图例 / 标签文字用系统字体,不沿用 chart 自带的
 * font-script(拉丁手写体,中文 fallback 割裂 —— 同 Phase 33 日历的处理)。
 */

/**
 * 与 chart-types.ts 的 SLOT_KEYS 保持一致(ink 绘制取 --ll-<slot> 色,
 * 不读 config.color,所以图例色标必须对齐同一份槽位表)。
 */
const SLOT_KEYS = ["marker", "ink-you", "green", "hi-deep", "grape", "red", "pencil", "orange-text"] as const;

const numberFormat = new Intl.NumberFormat("zh-CN");

export function PaperStats({ stats }: { stats: NoteStats }) {
  const dailyRows = stats.daily.map((d) => ({ day: d.label, count: d.count }));
  const spaceRows = stats.spaces.map((s) => ({ name: s.title, count: s.count }));
  const spaceConfig = Object.fromEntries(
    stats.spaces.map((s) => [s.title, { label: s.title }]),
  );

  return (
    <Paper
      stock="paper"
      rules="none"
      tilt={false}
      shadow="card"
      seed="paper-stats"
      className="px-4 pt-5 pb-4"
    >
      <h2 className="font-body text-[0.92rem] leading-[1.4] font-semibold text-ink">笔记动态</h2>

      {stats.error ? (
        <p className="font-body mt-3 text-[0.74rem] leading-[1.7] text-pencil-text" role="status">
          统计暂时不可用。
        </p>
      ) : stats.totalNotes === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-2 pb-1 text-center">
          <Doodle name="sprout" size={56} seed="paper-stats-empty" aria-hidden="true" />
          <p className="font-body text-[0.74rem] leading-[1.7] text-pencil-text">
            还没有可统计的笔记。
          </p>
        </div>
      ) : (
        <>
          {/* 总量两格:数字用系统字体 + ll-num,可扫读(§3.2-7 禁手绘数字) */}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <StatBlock label="笔记" value={stats.totalNotes} unit="篇" />
            <StatBlock label="字数" value={stats.totalCharacters} unit="字" />
          </div>

          <Separator className="my-3.5" seed="paper-stats-sep-1" />

          <section aria-label="近 14 天每日新增">
            <p className="font-body text-[0.72rem] leading-[1.6] text-pencil-text">
              近 14 天新增{" "}
              <span className="ll-num font-semibold text-ink">{stats.periodCount}</span> 篇
            </p>
            {stats.periodCount > 0 ? (
              <BarChart
                data={dailyRows}
                xKey="day"
                config={{ count: { label: "新增" } }}
                className="mt-1 h-24 w-full"
                showYAxis={false}
                showGrid={false}
                label="近 14 天每日新增"
                seed="paper-stats-daily"
                animate={false}
              />
            ) : (
              <p className="font-body mt-2 text-[0.72rem] leading-[1.7] text-pencil-text">
                这 14 天还没有新笔记。
              </p>
            )}
          </section>

          <Separator className="my-3.5" seed="paper-stats-sep-2" />

          <section aria-label="分册分布">
            <p className="font-body text-[0.72rem] leading-[1.6] text-pencil-text">分册分布</p>
            {spaceRows.length > 0 ? (
              <>
                <DonutChart
                  data={spaceRows}
                  nameKey="name"
                  valueKey="count"
                  config={spaceConfig}
                  className="mx-auto mt-1 aspect-square h-28 w-28"
                  showLabels={false}
                  legend={false}
                  label="分册分布"
                  seed="paper-stats-spaces"
                  animate={false}
                />
                <ul className="mt-2 space-y-1.5">
                  {stats.spaces.map((s, i) => (
                    <li key={s.key} className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: `var(--ll-${SLOT_KEYS[i % SLOT_KEYS.length]})` }}
                      />
                      <span
                        className="font-body min-w-0 flex-1 truncate text-[0.7rem] leading-[1.6] text-ink-soft"
                        title={s.title}
                      >
                        {s.title}
                      </span>
                      <span className="font-body ll-num text-[0.7rem] font-semibold text-ink">
                        {s.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>

          {!stats.complete ? (
            <p className="font-body mt-3 text-[0.62rem] leading-[1.6] text-pencil-text">
              笔记较多,统计只覆盖最近 {STATS_MAX_NOTES} 篇。
            </p>
          ) : null}
        </>
      )}

      <p className="font-body mt-3.5 text-[0.62rem] leading-[1.6] text-pencil-text">
        按笔记创建时间统计 · 不含归档
      </p>
    </Paper>
  );
}

/** 总量小格:标签小字 + 大数字(系统字体、tabular-nums)。 */
function StatBlock({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <div className="min-w-0">
      <div className="font-body text-[0.62rem] leading-[1.5] text-pencil-text">{label}</div>
      <div className="font-body ll-num mt-0.5 text-[1.1rem] leading-[1.3] font-semibold text-ink">
        {numberFormat.format(value)}
        <span className="font-body ms-0.5 text-[0.62rem] font-normal text-pencil-text">{unit}</span>
      </div>
    </div>
  );
}
