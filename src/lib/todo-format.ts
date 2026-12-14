import {
  isDayUnit,
  type Reminder,
  type ReminderUnit,
  type Repeat,
  type RepeatFreq,
} from "@/schemas/todo";

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"] as const;

export const REPEAT_UNIT_LABEL: Record<RepeatFreq, string> = {
  day: "天",
  week: "週",
  month: "個月",
  year: "年",
};

export const REMINDER_UNIT_LABEL: Record<ReminderUnit, string> = {
  minute: "分鐘",
  hour: "小時",
  day: "天",
  week: "週",
};

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** `YYYY-MM-DD` 當成 UTC 午夜處理，日期運算不受執行環境時區影響。 */
function utcMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function monthDay(date: string): string {
  return date.slice(5).replace("-", "/");
}

/** 例如 2026-12-14 → 「第 2 個週一」。 */
export function nthWeekdayLabel(date: string): string {
  const d = new Date(utcMs(date));
  return `第 ${Math.ceil(d.getUTCDate() / 7)} 個週${WEEKDAY_LABELS[d.getUTCDay()]}`;
}

export function weekdayOf(date: string): number {
  return new Date(utcMs(date)).getUTCDay();
}

export function dayOfMonth(date: string): number {
  return new Date(utcMs(date)).getUTCDate();
}

/** 例如「每 2 週的週一、三，共 10 次」；`withEnd` 為 false 時省略「持續多久」。 */
export function repeatSummary(repeat: Repeat | null, dueDate: string | null, withEnd = true): string {
  if (!repeat) return "不重複";
  let text = `每${repeat.interval > 1 ? ` ${repeat.interval} ` : ""}${REPEAT_UNIT_LABEL[repeat.freq]}`;
  if (repeat.freq === "week") {
    text += `的週${[...repeat.weekdays].sort((a, b) => a - b).map((i) => WEEKDAY_LABELS[i]).join("、")}`;
  }
  if (repeat.freq === "month" && dueDate) {
    text += `的${repeat.monthMode === "date" ? `${dayOfMonth(dueDate)} 號` : nthWeekdayLabel(dueDate)}`;
  }
  if (!withEnd) return text;
  switch (repeat.end.type) {
    case "never":
      return `${text}，永遠`;
    case "count":
      return `${text}，共 ${repeat.end.count} 次`;
    case "until":
      return `${text}，至 ${monthDay(repeat.end.date)}`;
  }
}

export function reminderSummary(reminder: Reminder): string {
  if (reminder.at !== null) {
    return `提前 ${reminder.amount} ${REMINDER_UNIT_LABEL[reminder.unit]}，${reminder.at}`;
  }
  return reminder.amount === 0 ? "準時" : `提前 ${reminder.amount} ${REMINDER_UNIT_LABEL[reminder.unit]}`;
}

export function remindersSummary(reminders: readonly Reminder[]): string {
  return reminders.length === 0 ? "不提醒" : reminders.map(reminderSummary).join("；");
}

export interface FireAt {
  date: string;
  time: string;
}

/** 這筆提醒實際會響的日期與時間；分鐘、小時的提醒但待辦沒有時間時回傳 null。 */
export function reminderFireAt(
  reminder: Reminder,
  dueDate: string,
  dueTime: string | null,
): FireAt | null {
  if (isDayUnit(reminder.unit)) {
    if (reminder.at === null) return null;
    const days = reminder.amount * (reminder.unit === "week" ? 7 : 1);
    return { date: new Date(utcMs(dueDate) - days * DAY_MS).toISOString().slice(0, 10), time: reminder.at };
  }
  if (dueTime === null) return null;
  const [hour, minute] = dueTime.split(":").map(Number);
  const dueMs = utcMs(dueDate) + ((hour ?? 0) * 60 + (minute ?? 0)) * MINUTE_MS;
  const back = reminder.amount * (reminder.unit === "hour" ? 60 : 1) * MINUTE_MS;
  const iso = new Date(dueMs - back).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
