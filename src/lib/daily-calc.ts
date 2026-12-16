import type { DailyInput } from "@/schemas/daily-input";

/**
 * 每日項目的純計算（不依賴 Firebase）：App 與 MCP 共用同一份，連續天數不存欄位、由打卡紀錄算出。
 * 日期一律是 Asia/Taipei 的 YYYY-MM-DD 字串。
 */

/** 連續天數只往回看這麼多天；超過顯示為「120+」。打卡紀錄的監聽範圍也用這個值。 */
export const STREAK_WINDOW_DAYS = 120;
/** 最多可以補打卡（或取消）到幾天前。 */
export const BACKFILL_DAYS = 7;

type Schedule = Pick<DailyInput, "weekdays" | "startDate">;

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0=週日…6=週六。 */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** 那天這個項目要不要做：星期有排、且不早於開始日期。 */
export function isDue(schedule: Schedule, date: string): boolean {
  return date >= schedule.startDate && schedule.weekdays.includes(weekdayOf(date));
}

/** 回傳 null 代表可以打卡或取消；否則是給使用者看的原因。 */
export function checkInError(schedule: Schedule, date: string, today: string): string | null {
  if (date > today) return "不能替未來的日期打卡";
  if (date < addDays(today, -BACKFILL_DAYS)) return `只能補打卡到 ${BACKFILL_DAYS} 天前`;
  if (date < schedule.startDate) return "這天早於項目的開始日期";
  if (!schedule.weekdays.includes(weekdayOf(date))) return "這天沒有排程";
  return null;
}

export interface Streak {
  days: number;
  /** true 代表已到 STREAK_WINDOW_DAYS 的上限，實際可能更長（顯示「120+」）。 */
  capped: boolean;
}

/**
 * 連續天數：從今天往回走，只看有排程的日子。
 * 今天有排程但還沒打卡不算中斷也不加；過去有排程卻沒打卡就中斷；沒排程的日子跳過；早於開始日期結束。
 */
export function currentStreak(schedule: Schedule, done: ReadonlySet<string>, today: string): Streak {
  let days = 0;
  for (let offset = 0; offset < STREAK_WINDOW_DAYS; offset++) {
    const date = addDays(today, -offset);
    if (date < schedule.startDate) return { days, capped: false };
    if (!schedule.weekdays.includes(weekdayOf(date))) continue;
    if (done.has(date)) days++;
    else if (date !== today) return { days, capped: false };
  }
  // 走完整個窗口都沒中斷：開始日期更早時，實際連續天數可能更長。
  return { days, capped: schedule.startDate < addDays(today, -(STREAK_WINDOW_DAYS - 1)) };
}

export function streakLabel(streak: Streak): string {
  return `${streak.days}${streak.capped ? "+" : ""}`;
}

export type DayStatus = "done" | "missed" | "pending" | "off" | "future";

export function dayStatus(schedule: Schedule, done: ReadonlySet<string>, date: string, today: string): DayStatus {
  if (date > today) return "future";
  if (!isDue(schedule, date)) return "off";
  if (done.has(date)) return "done";
  return date === today ? "pending" : "missed";
}

/** 結束於 endDate 的連續 days 天，由舊到新。 */
export function statusRange(
  schedule: Schedule,
  done: ReadonlySet<string>,
  endDate: string,
  days: number,
  today: string,
): Array<{ date: string; status: DayStatus }> {
  const out: Array<{ date: string; status: DayStatus }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endDate, -i);
    out.push({ date, status: dayStatus(schedule, done, date, today) });
  }
  return out;
}

export interface RangeStats {
  /** 區間內已經結束、有排程的天數（今天還沒打卡不算）。 */
  scheduled: number;
  done: number;
}

export function rangeStats(range: ReadonlyArray<{ status: DayStatus }>): RangeStats {
  let scheduled = 0;
  let done = 0;
  for (const { status } of range) {
    if (status === "done") {
      scheduled++;
      done++;
    } else if (status === "missed") scheduled++;
  }
  return { scheduled, done };
}

interface Orderable {
  order: string;
  createdAt: { toMillis(): number };
}

/** 手動排序（order 字串）在前，沒排過的（空字串）在後；同序再依建立時間。 */
export function sortDailies<T extends Orderable>(dailies: readonly T[]): T[] {
  return dailies.toSorted((a, b) => {
    if (a.order !== b.order) {
      if (a.order === "") return 1;
      if (b.order === "") return -1;
      return a.order < b.order ? -1 : 1;
    }
    return a.createdAt.toMillis() - b.createdAt.toMillis();
  });
}

const WEEKDAY_CHARS = ["日", "一", "二", "三", "四", "五", "六"] as const;
/** 畫面上的星期順序：週一排最前、週日最後。 */
export const WEEKDAY_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];

export function weekdayChar(weekday: number): string {
  return WEEKDAY_CHARS[weekday] ?? "";
}

/** 「每天」或「週一三五」。 */
export function weekdaysLabel(weekdays: readonly number[]): string {
  if (weekdays.length === 7) return "每天";
  return `週${WEEKDAY_ORDER.filter((d) => weekdays.includes(d)).map(weekdayChar).join("")}`;
}
