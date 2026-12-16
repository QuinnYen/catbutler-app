"use client";

import {
  BACKFILL_DAYS,
  addDays,
  checkInError,
  currentStreak,
  rangeStats,
  statusRange,
  streakLabel,
  weekdayOf,
  weekdaysLabel,
  type DayStatus,
} from "@/lib/daily-calc";
import type { Daily } from "@/schemas/daily";

const CELL_CLASS: Record<DayStatus, string> = {
  done: "bg-mint",
  missed: "bg-white",
  pending: "bg-white !border-[4px]",
  off: "border-dashed bg-foreground/10 opacity-70",
  future: "border-dotted opacity-30",
};

const CELL_LABEL: Record<DayStatus, string> = {
  done: "已打卡",
  missed: "漏打",
  pending: "今天還沒打卡",
  off: "沒有排程",
  future: "還沒到",
};

const WEEK_HEADS = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKS = 5;

interface DailyDetailProps {
  daily: Daily;
  doneDates: ReadonlySet<string>;
  today: string;
  /** 打卡或取消指定日期（只會在補打卡範圍內呼叫）。 */
  onToggleDate: (daily: Daily, date: string, done: boolean) => void;
  onEdit: () => void;
}

/** 項目詳情：連續天數、本月與近 30 天統計、5 週的月曆熱度圖（過去 7 天可補打卡或取消）。 */
export function DailyDetail({ daily, doneDates, today, onToggleDate, onEdit }: DailyDetailProps) {
  const streak = currentStreak(daily, doneDates, today);
  const weekEnd = addDays(today, 6 - weekdayOf(today));
  const cells = statusRange(daily, doneDates, weekEnd, WEEKS * 7, today);
  const monthStart = `${today.slice(0, 8)}01`;
  const month = rangeStats(statusRange(daily, doneDates, today, Number(today.slice(8)), today));
  const last30 = rangeStats(statusRange(daily, doneDates, today, 30, today));
  const rate = last30.scheduled === 0 ? null : Math.round((last30.done / last30.scheduled) * 100);

  return (
    <section aria-label={daily.title} className="mt-4">
      <div className="neo-box flex items-center gap-4 !rounded-3xl !bg-lemon p-4 !shadow-[5px_5px_0_var(--foreground)]">
        <span className="text-5xl font-black leading-none">{streakLabel(streak)}</span>
        <span>
          <span className="block text-lg font-black leading-tight">天連續</span>
          <span className="block text-xs font-bold opacity-80">
            {weekdaysLabel(daily.weekdays)}，自 {daily.startDate} 起
          </span>
        </span>
      </div>
      {daily.note ? <p className="mt-3 whitespace-pre-wrap break-words text-sm">{daily.note}</p> : null}

      <div className="mt-3.5 grid grid-cols-2 gap-3">
        <div className="neo-box !rounded-2xl px-3 py-2 !shadow-[3px_3px_0_var(--foreground)]">
          <span className="block text-xs font-bold">本月（{monthStart.slice(5, 7)} 月）</span>
          <b className="text-xl font-black">
            {month.done} / {month.scheduled} 天
          </b>
        </div>
        <div className="neo-box !rounded-2xl px-3 py-2 !shadow-[3px_3px_0_var(--foreground)]">
          <span className="block text-xs font-bold">近 30 天</span>
          <b className="text-xl font-black">{rate === null ? "–" : `${rate}%`}</b>
        </div>
      </div>

      <div className="neo-box mt-3.5 !rounded-2xl p-3 !shadow-[4px_4px_0_var(--foreground)]">
        <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-xs font-black" aria-hidden="true">
          {WEEK_HEADS.map((head) => (
            <span key={head}>{head}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map(({ date, status }) => {
            const base = `flex aspect-square items-center justify-center rounded-lg border-[2.5px] border-foreground text-[11px] font-bold ${CELL_CLASS[status]}`;
            const label = `${date} ${CELL_LABEL[status]}`;
            const editable = (status === "done" || status === "missed" || status === "pending") && checkInError(daily, date, today) === null;
            return editable ? (
              <button
                key={date}
                type="button"
                aria-label={`${label}，點一下${status === "done" ? "取消打卡" : "打卡"}`}
                aria-pressed={status === "done"}
                onClick={() => onToggleDate(daily, date, status !== "done")}
                className={base}
              >
                {Number(date.slice(8))}
              </button>
            ) : (
              <span key={date} role="img" aria-label={label} className={base}>
                {Number(date.slice(8))}
              </span>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3 text-xs font-bold">
          <span>綠色：已打卡</span>
          <span>白色：漏打</span>
          <span>斜線：沒有排程</span>
        </p>
      </div>
      <p className="mt-2 text-xs font-bold opacity-75">
        可以點今天與過去 {BACKFILL_DAYS} 天內的格子補打卡或取消，更早的只能看。
      </p>

      <div className="mt-4 flex gap-2.5">
        <button type="button" onClick={onEdit} className="neo-btn rounded-full shadow-[3px_3px_0_var(--foreground)]">
          編輯
        </button>
      </div>
    </section>
  );
}
