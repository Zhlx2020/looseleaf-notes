"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zhCN } from "react-day-picker/locale";

import { Calendar } from "@/components/ui/calendar";
import { Paper } from "@/components/ui/paper";

/**
 * 侧栏日历(Phase 33)—— 官方 calendar 组件的本地化封装。
 *
 * - 侧栏是 176px 宽,官方月历默认 40px 单元格放不下:用 `[--cell:1.4rem]`
 *   收窄到 7 列 156.8px;数字/标题/星期全部改用系统字体 + tabular-nums,
 *   手绘感只留组件自带的圈选、下划线、格线(宪法 §3.1:手绘感来自装饰,不来自字形)。
 * - 点某天 → `?date=YYYY-MM-DD`(保留 view/q/tag,清掉 page);再点同一天 = 取消。
 * - 日期按服务器本地时区解释,数据层用 CEL `created_ts` 半开区间过滤。
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseIsoDate(iso: string | null): Date | undefined {
  if (!iso || !ISO_DATE.test(iso)) return undefined;
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return undefined;
  }
  return date;
}

function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 中文单字星期,避免两字表头在 22px 单元格里换行。 */
const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

export function ShelfCalendar() {
  const router = useRouter();
  const params = useSearchParams();
  const dateParam = params.get("date");
  const selected = parseIsoDate(dateParam);

  const pick = (day: Date | undefined) => {
    const sp = new URLSearchParams(params.toString());
    sp.delete("page");
    if (!day) {
      sp.delete("date");
    } else {
      const iso = toIsoDate(day);
      if (iso === dateParam) sp.delete("date");
      else sp.set("date", iso);
    }
    const qs = sp.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  return (
    <section aria-label="按日期筛选笔记" className="mx-1">
      <Paper
        stock="paper"
        rules="none"
        tilt={false}
        seed="shelf-calendar"
        className="flex justify-center px-1 py-1.5"
      >
        <Calendar
          mode="single"
          locale={zhCN}
          selected={selected}
          defaultMonth={selected}
          onSelect={pick}
          showOutsideDays={false}
          // 官方月历的标题/星期/数字用 font-script(拉丁手写体),中文会 fallback 且数字需可扫读;
          // 这里统一换回系统中文字体栈(宪法 §3.2-1 / §3.2-7),手绘笔迹由组件自带的圈选与格线提供。
          formatters={{
            formatCaption: (month) =>
              `${month.getFullYear()}.${String(month.getMonth() + 1).padStart(2, "0")}`,
            formatWeekdayName: (weekday) => WEEKDAY[weekday.getDay()],
          }}
          className="p-0 [--cell:1.4rem]"
          classNames={{
            month_caption: "min-h-(--cell)",
            caption_label: "font-body text-[0.76rem] font-semibold tracking-wide text-ink select-none",
            nav: "h-(--cell)",
            button_previous: "size-5! [&_svg]:size-3!",
            button_next: "size-5! [&_svg]:size-3!",
            weekday: "h-5! font-body text-[0.62rem] text-pencil-text",
            day_button: "font-body text-[0.78rem]! font-medium tabular-nums",
          }}
        />
      </Paper>
      <p className="font-body mt-1 px-1 text-[0.64rem] leading-[1.5] text-pencil-text">
        {selected ? (
          <>
            只看 {selected.getMonth() + 1} 月 {selected.getDate()} 日 · 再点一次取消
          </>
        ) : (
          "点一天,只看当天"
        )}
      </p>
    </section>
  );
}
