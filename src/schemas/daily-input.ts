import { z } from "zod";
import { dueDateSchema } from "@/schemas/todo-input";

/** 欄位長度上限；須與 firestore.rules 一致（tests/firestore.rules.test.ts 會驗證）。 */
export const DAILY_TITLE_MAX = 100;
export const DAILY_NOTE_MAX = 500;
/** 手動排序用的順序字串長度上限（與待辦相同）。 */
export const DAILY_ORDER_MAX = 16;

export const ALL_WEEKDAYS: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/** 0=週日…6=週六（與待辦的重複一致）；至少一天，不可重複。七天全選就是每天。 */
export const weekdaysSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1, "請至少選一個星期")
  .max(7)
  .refine((days) => new Set(days).size === days.length, "星期不可重複");

/** 每日項目的使用者欄位：表單與 MCP 參數共用。日期是 Asia/Taipei 的 YYYY-MM-DD。 */
export const dailyInputSchema = z.object({
  title: z.string().trim().min(1, "請輸入名稱").max(DAILY_TITLE_MAX, `名稱最多 ${DAILY_TITLE_MAX} 字`),
  note: z.string().trim().max(DAILY_NOTE_MAX, `備註最多 ${DAILY_NOTE_MAX} 字`),
  weekdays: weekdaysSchema,
  /** 開始日期：之前的日子不算漏打。 */
  startDate: dueDateSchema,
});

export type DailyInput = z.infer<typeof dailyInputSchema>;

/**
 * `users/{uid}/dailies/{dailyId}` 文件的 schema。時間欄位的類別由呼叫端帶入
 * （瀏覽器端與 Admin SDK 的 Timestamp 是不同類別）。purgeAt 不為 null 代表在垃圾桶，值是到期自動永久刪除的時間。
 */
export function createDailyDocSchema<T extends z.ZodType>(timestamp: T) {
  return dailyInputSchema.extend({
    order: z.string().max(DAILY_ORDER_MAX),
    purgeAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

/**
 * `users/{uid}/dailyLogs/{dailyId}_{date}`：存在就代表那天已打卡，取消打卡就是刪除。
 * 文件 id 固定，所以同一天重複打卡不會多一筆。
 */
export function createDailyLogDocSchema<T extends z.ZodType>(timestamp: T) {
  return z.object({
    dailyId: z.string().min(1).max(128),
    date: dueDateSchema,
    doneAt: timestamp,
  });
}

export function dailyLogId(dailyId: string, date: string): string {
  return `${dailyId}_${date}`;
}
