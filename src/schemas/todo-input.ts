import { z } from "zod";

/** 欄位長度上限；須與 firestore.rules 一致（tests/firestore.rules.test.ts 會驗證）。 */
export const TODO_TITLE_MAX = 200;
export const TODO_NOTE_MAX = 2000;
export const TODO_LOCATION_MAX = 100;
export const REMINDER_MAX = 5;
export const LIST_NAME_MAX = 50;
/** 手動排序用的順序字串長度上限。 */
export const TODO_ORDER_MAX = 16;
/** 垃圾桶保留天數；purgeAt = 刪除時間 + 這麼多天，由 Firestore TTL 到期自動永久刪除。 */
export const TRASH_DAYS = 30;

/** `YYYY-MM-DD`，Asia/Taipei 的日期，且必須是真實存在的日期。 */
export const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式需為 YYYY-MM-DD")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "日期不存在");

/** `HH:mm`（24 小時制，Asia/Taipei）。 */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "時間格式需為 HH:mm");

export const REMINDER_UNITS = ["minute", "hour", "day", "week"] as const;
export type ReminderUnit = (typeof REMINDER_UNITS)[number];

/** 單位為天、週時，提醒要指定當天幾點。 */
export function isDayUnit(unit: ReminderUnit): boolean {
  return unit === "day" || unit === "week";
}

/** 提前 `amount` 個 `unit` 提醒；天、週用 `at` 指定鐘點，分鐘、小時的 `at` 為 null。 */
export const reminderSchema = z
  .object({
    amount: z.number().int().min(0).max(999),
    unit: z.enum(REMINDER_UNITS),
    at: timeSchema.nullable(),
  })
  .refine((r) => isDayUnit(r.unit) === (r.at !== null), "天、週的提醒需要指定時間");

export type Reminder = z.infer<typeof reminderSchema>;

export const REPEAT_FREQS = ["day", "week", "month", "year"] as const;
export type RepeatFreq = (typeof REPEAT_FREQS)[number];

export const repeatEndSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("never") }),
  z.object({ type: z.literal("count"), count: z.number().int().min(1).max(999) }),
  z.object({ type: z.literal("until"), date: dueDateSchema }),
]);

export type RepeatEnd = z.infer<typeof repeatEndSchema>;

/** 每 `interval` 個 `freq`。`weekdays`（0=週日）只在每週使用，`monthMode` 只在每月使用。 */
export const repeatSchema = z
  .object({
    freq: z.enum(REPEAT_FREQS),
    interval: z.number().int().min(1).max(999),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7),
    monthMode: z.enum(["date", "nth"]),
    end: repeatEndSchema,
  })
  .refine((r) => r.freq !== "week" || r.weekdays.length > 0, "請至少選一個星期");

export type Repeat = z.infer<typeof repeatSchema>;

export const todoFieldsSchema = z.object({
  title: z.string().trim().min(1, "請輸入標題").max(TODO_TITLE_MAX, `標題最多 ${TODO_TITLE_MAX} 字`),
  note: z.string().trim().max(TODO_NOTE_MAX, `備註最多 ${TODO_NOTE_MAX} 字`),
  dueDate: dueDateSchema.nullable(),
  dueTime: timeSchema.nullable(),
  location: z.string().trim().max(TODO_LOCATION_MAX, `地點最多 ${TODO_LOCATION_MAX} 字`),
  repeat: repeatSchema.nullable(),
  reminders: z.array(reminderSchema).max(REMINDER_MAX, `提醒最多 ${REMINDER_MAX} 筆`),
  /** 分類。null 代表未分類（收件匣）。 */
  listId: z.string().min(1).nullable(),
  /** 重要（愛心）。 */
  important: z.boolean(),
});

/** 表單與（日後）MCP 參數共用：使用者可以輸入的待辦欄位。 */
export const todoInputSchema = todoFieldsSchema.superRefine((todo, ctx) => {
  if (todo.dueDate === null) {
    if (todo.dueTime !== null || todo.repeat !== null || todo.reminders.length > 0) {
      ctx.addIssue({ code: "custom", message: "設定時間、重複或提醒前，請先選日期", path: ["dueDate"] });
    }
    return;
  }
  if (todo.dueTime === null && todo.reminders.some((r) => !isDayUnit(r.unit))) {
    ctx.addIssue({ code: "custom", message: "分鐘、小時的提醒需要先設定時間", path: ["dueTime"] });
  }
});

export type TodoInput = z.infer<typeof todoInputSchema>;

export const listInputSchema = z.object({
  name: z.string().trim().min(1, "請輸入清單名稱").max(LIST_NAME_MAX, `名稱最多 ${LIST_NAME_MAX} 字`),
});

export type ListInput = z.infer<typeof listInputSchema>;

/**
 * `users/{uid}/todos/{todoId}` 文件的 schema。時間欄位的類別由呼叫端帶入：
 * 瀏覽器端用 firebase/firestore 的 Timestamp，伺服器端用 firebase-admin 的 Timestamp，兩者是不同類別。
 * dueTime、location、repeat、reminders、important、order、purgeAt 是後加的欄位，之前寫入的文件沒有，讀取時補預設值。
 * order：手動排序的順序字串（空字串代表尚未排過，排在已排序的後面）。
 * purgeAt：不為 null 代表在垃圾桶，值是到期自動永久刪除的時間。
 */
export function createTodoDocSchema<T extends z.ZodType>(timestamp: T) {
  return todoFieldsSchema.extend({
    dueTime: timeSchema.nullable().default(null),
    location: z.string().default(""),
    repeat: repeatSchema.nullable().default(null),
    reminders: z.array(reminderSchema).default([]),
    important: z.boolean().default(false),
    order: z.string().max(TODO_ORDER_MAX).default(""),
    purgeAt: timestamp.nullable().default(null),
    done: z.boolean(),
    doneAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

/** `users/{uid}/lists/{listId}` 文件的 schema（時間欄位類別同上）。 */
export function createListDocSchema<T extends z.ZodType>(timestamp: T) {
  return listInputSchema.extend({
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}
