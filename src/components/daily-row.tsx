"use client";

import type { CSSProperties, ReactNode, Ref } from "react";
import { Check } from "lucide-react";
import { currentStreak, statusRange, streakLabel, weekdaysLabel, type DayStatus } from "@/lib/daily-calc";
import type { Daily } from "@/schemas/daily";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const DOT_CLASS: Record<DayStatus, string> = {
  done: "bg-mint",
  missed: "bg-white",
  pending: "bg-white !border-[3px]",
  off: "border-dashed bg-foreground/10",
  future: "opacity-30",
};

const DOT_LABEL: Record<DayStatus, string> = {
  done: "已打卡",
  missed: "漏打",
  pending: "今天",
  off: "無排程",
  future: "未到",
};

interface DailyRowProps {
  daily: Daily;
  doneDates: ReadonlySet<string>;
  today: string;
  /** 有值才顯示打卡框（今天有排程的項目）。 */
  onToggle?: (daily: Daily) => void;
  onOpen: (daily: Daily) => void;
  /** 右側的拖曳把手（整理順序時才有）。 */
  grip?: ReactNode;
  rowRef?: Ref<HTMLLIElement>;
  style?: CSSProperties;
  dragging?: boolean;
}

/** 一張每日項目卡片：打卡框、名稱、星期與連續天數、最近 7 天的小方塊。 */
export function DailyRow({ daily, doneDates, today, onToggle, onOpen, grip, rowRef, style, dragging = false }: DailyRowProps) {
  const streak = currentStreak(daily, doneDates, today);
  const doneToday = doneDates.has(today);
  const recent = statusRange(daily, doneDates, today, 7, today);
  return (
    <li
      ref={rowRef}
      style={style}
      className={cn(cardClassName, `flex items-center !rounded-2xl !shadow-[3px_3px_0_var(--foreground)] ${
        dragging ? "relative z-10 !bg-lemon/40 !shadow-[7px_7px_0_var(--foreground)]" : ""
      } ${onToggle ? "" : "!bg-white/70"}`)}
    >
      {onToggle ? (
        <button
          type="button"
          aria-label={doneToday ? `取消今天的打卡：${daily.title}` : `今天打卡：${daily.title}`}
          aria-pressed={doneToday}
          onClick={() => onToggle(daily)}
          className="flex size-12 shrink-0 items-center justify-center"
        >
          <span
            className={`flex size-6 items-center justify-center rounded-lg border-[3px] border-foreground ${
              doneToday ? "bg-mint" : "bg-white"
            }`}
          >
            {doneToday ? <Check size={16} /> : null}
          </span>
        </button>
      ) : (
        <span className="w-3 shrink-0" aria-hidden="true" />
      )}
      <button type="button" onClick={() => onOpen(daily)} className="min-h-11 min-w-0 flex-1 py-1.5 pr-3 text-left">
        <span className={`block break-words font-bold ${onToggle && doneToday ? "line-through opacity-50" : ""}`}>
          {daily.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="opacity-75">{weekdaysLabel(daily.weekdays)}</span>
          {streak.days > 0 ? (
            <span className="rounded-full border-2 border-foreground bg-lemon px-2 font-black">
              連續 {streakLabel(streak)} 天
            </span>
          ) : null}
        </span>
        <span className="mt-1 flex gap-[3px]" role="img" aria-label="最近 7 天的打卡狀況">
          {recent.map(({ date, status }) => (
            <span
              key={date}
              title={`${date} ${DOT_LABEL[status]}`}
              className={`size-3.5 rounded-[5px] border-2 border-foreground ${DOT_CLASS[status]}`}
            />
          ))}
        </span>
      </button>
      {grip}
    </li>
  );
}
