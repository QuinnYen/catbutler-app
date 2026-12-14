import { z } from "zod";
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
