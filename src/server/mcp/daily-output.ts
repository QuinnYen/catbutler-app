import { currentStreak, isDue, statusRange } from "@/lib/daily-calc";
import type { DailySummary } from "@/schemas/mcp";
import { inTrashNow, type ServerDaily } from "@/server/dailies";

/** 摘要的「最近 7 天」天數。 */
export const RECENT_DAYS = 7;

/** date 是被查詢的那一天；連續天數與最近 7 天一律截至 today。 */
export function toDailySummary(
  daily: ServerDaily,
  done: ReadonlySet<string>,
  date: string,
  today: string,
  nowMs: number,
): DailySummary {
  const inTrash = inTrashNow(daily, nowMs);
  return {
    id: daily.id,
    title: daily.title,
    note: daily.note,
    weekdays: daily.weekdays,
    startDate: daily.startDate,
    inTrash,
    trashExpiresAt: inTrash && daily.purgeAt !== null ? new Date(daily.purgeAt.toMillis()).toISOString() : null,
    scheduledOnDate: isDue(daily, date),
    doneOnDate: done.has(date),
    streak: currentStreak(daily, done, today),
    recent: statusRange(daily, done, today, RECENT_DAYS, today),
  };
}
