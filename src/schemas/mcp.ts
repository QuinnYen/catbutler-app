import { z } from "zod";
import { dailyInputSchema } from "@/schemas/daily-input";
import { dueDateSchema, listInputSchema, reminderSchema, repeatSchema, todoFieldsSchema } from "@/schemas/todo-input";

/** Firestore 文件 id（含 uid）。擋掉 "/" 與其他字元，避免路徑被改寫到別的集合。 */
export const idSchema = z.string().regex(/^[A-Za-z0-9]{1,128}$/, "id 格式不正確");

/** 清單類 tools 只回備註的前這麼多字，完整備註用 get_todo。 */
export const NOTE_PREVIEW_CHARS = 120;

const limitSchema = (fallback: number) => z.number().int().min(1).max(100).default(fallback);

// ── 輸出 ──

/** 清單用的待辦摘要：備註只有預覽。時間一律為 ISO 8601（UTC）；日期與鐘點為 Asia/Taipei。 */
export const todoSummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  notePreview: z.string(),
  dueDate: dueDateSchema.nullable(),
  dueTime: z.string().nullable(),
  location: z.string(),
  repeat: repeatSchema.nullable(),
  reminders: z.array(reminderSchema),
  listId: z.string().nullable(),
  listName: z.string().nullable(),
  important: z.boolean(),
  done: z.boolean(),
  doneAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  inTrash: z.boolean(),
  /** 在垃圾桶時，到期自動永久刪除的時間。 */
  trashExpiresAt: z.string().nullable(),
});
export type TodoSummary = z.infer<typeof todoSummarySchema>;

/** get_todo 用：完整備註。 */
export const todoDetailSchema = todoSummarySchema.omit({ notePreview: true }).extend({ note: z.string() });
export type TodoDetail = z.infer<typeof todoDetailSchema>;

export const todoListOutputSchema = z.object({
  todos: z.array(todoSummarySchema),
  /** 符合條件的總筆數；大於 todos 的長度代表結果被截斷。 */
  total: z.number().int(),
});

export const getTodayOutputSchema = z.object({
  date: dueDateSchema,
  overdue: z.array(todoSummarySchema),
  today: z.array(todoSummarySchema),
});

export const getTodoOutputSchema = z.object({ todo: todoDetailSchema });

export const listCategoriesOutputSchema = z.object({
  categories: z.array(z.object({ id: idSchema, name: z.string(), openCount: z.number().int() })),
});

// ── 輸入 ──

export const getTodayInputSchema = z.object({});

export const listTodosInputSchema = z.object({
  view: z.enum(["all", "today", "important", "done"]).default("all"),
  /** 分類 id；"none" 代表未分類。省略代表全部分類。 */
  listId: z.union([idSchema, z.literal("none")]).optional(),
  dueFrom: dueDateSchema.optional(),
  dueTo: dueDateSchema.optional(),
  limit: limitSchema(30),
});

export const searchTodosInputSchema = z.object({
  query: z.string().trim().min(1).max(100),
  includeDone: z.boolean().default(true),
  limit: limitSchema(30),
});

export const getTodoInputSchema = z.object({ id: idSchema });

export const listCategoriesInputSchema = z.object({});

export const listTrashInputSchema = z.object({ limit: limitSchema(30) });

// ── 寫入：輸出 ──

export const categoryOutputSchema = z.object({
  category: z.object({ id: idSchema, name: z.string() }),
});

// ── 寫入：輸入 ──

/** 新增：欄位與 App 表單相同，除標題外都有預設值（空備註、無日期、無重複、無提醒、未分類、不重要）。 */
export const createTodoInputSchema = todoFieldsSchema.partial().required({ title: true });

/** 更新：只傳要改的欄位；null 代表清除（可為 null 的欄位）。伺服器合併現有內容後整份重新驗證。 */
export const updateTodoInputSchema = todoFieldsSchema.partial().extend({ id: idSchema });

export const setTodoDoneInputSchema = z.object({ id: idSchema, done: z.boolean() });

export const trashTodoInputSchema = z.object({ id: idSchema });

export const restoreTodoInputSchema = z.object({ id: idSchema });

export const createCategoryInputSchema = listInputSchema;

export const renameCategoryInputSchema = listInputSchema.extend({ id: idSchema });

// ── 每日項目 ──

export const dayStatusSchema = z.enum(["done", "missed", "pending", "off", "future"]);

const dayEntrySchema = z.object({ date: dueDateSchema, status: dayStatusSchema });

/**
 * 每日項目摘要。streak 是截至今天的連續天數（只算有排程的日子，最多往回看 120 天，capped 為 true 代表更長）；
 * recent 是截至今天的最近 7 天，status：done 已打卡、missed 漏打、pending 今天還沒打、off 沒有排程、future 還沒到。
 */
export const dailySummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  note: z.string(),
  /** 0=週日…6=週六。 */
  weekdays: z.array(z.number().int()),
  startDate: dueDateSchema,
  inTrash: z.boolean(),
  /** 在垃圾桶時，到期自動永久刪除的時間。 */
  trashExpiresAt: z.string().nullable(),
  /** 查詢日期那天有沒有排程，以及是否已打卡。 */
  scheduledOnDate: z.boolean(),
  doneOnDate: z.boolean(),
  streak: z.object({ days: z.number().int(), capped: z.boolean() }),
  recent: z.array(dayEntrySchema),
});
export type DailySummary = z.infer<typeof dailySummarySchema>;

export const listDailiesOutputSchema = z.object({
  date: dueDateSchema,
  dailies: z.array(dailySummarySchema),
  /** 查詢日期那天有排程的項目數（不含已封存）與其中已打卡的數量。 */
  scheduledCount: z.number().int(),
  doneCount: z.number().int(),
});

export const getDailyOutputSchema = z.object({
  daily: dailySummarySchema,
  /** 截至今天、最近 days 天，由舊到新。 */
  history: z.array(dayEntrySchema),
  stats: z.object({
    /** 區間內已結束且有排程的天數（今天還沒打卡的不算）與其中已打卡的天數。 */
    scheduled: z.number().int(),
    done: z.number().int(),
    ratePercent: z.number().int().nullable(),
  }),
});

export const dailyOutputSchema = z.object({ daily: dailySummarySchema });

export const listDailiesInputSchema = z.object({
  /** 要看哪一天（Asia/Taipei，今天或之前 119 天內）。省略代表今天。 */
  date: dueDateSchema.optional(),
  /** scheduled：只列那天有排程的項目（預設）；all：全部項目。 */
  scope: z.enum(["scheduled", "all"]).default("scheduled"),
  /** 要不要一併列出垃圾桶內的項目。 */
  includeTrash: z.boolean().default(false),
});

export const getDailyInputSchema = z.object({
  id: idSchema,
  days: z.number().int().min(1).max(120).default(30),
});

/** 新增：除名稱外都有預設值（無備註、每天、今天開始）。 */
export const createDailyInputSchema = dailyInputSchema.partial().required({ title: true });

/** 更新：只傳要改的欄位。 */
export const updateDailyInputSchema = dailyInputSchema.partial().extend({ id: idSchema });

export const setDailyDoneInputSchema = z.object({
  id: idSchema,
  done: z.boolean(),
  /** 省略代表今天；最多補打卡到 7 天前，且那天必須有排程。 */
  date: dueDateSchema.optional(),
});

export const trashDailyInputSchema = z.object({ id: idSchema });
export const restoreDailyInputSchema = z.object({ id: idSchema });
