import { Timestamp } from "firebase/firestore";
import { z } from "zod";

/** 欄位長度上限；須與 firestore.rules 一致（tests/firestore.rules.test.ts 會驗證）。 */
export const TODO_TITLE_MAX = 200;
export const TODO_NOTE_MAX = 2000;
export const LIST_NAME_MAX = 50;

const timestampSchema = z.instanceof(Timestamp);

/** `YYYY-MM-DD`，Asia/Taipei 的日期，且必須是真實存在的日期。 */
export const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式需為 YYYY-MM-DD")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "日期不存在");

/** 表單與（日後）MCP 參數共用：使用者可以輸入的待辦欄位。 */
export const todoInputSchema = z.object({
  title: z.string().trim().min(1, "請輸入標題").max(TODO_TITLE_MAX, `標題最多 ${TODO_TITLE_MAX} 字`),
  note: z.string().trim().max(TODO_NOTE_MAX, `備註最多 ${TODO_NOTE_MAX} 字`),
  dueDate: dueDateSchema.nullable(),
  /** null 代表收件匣。 */
  listId: z.string().min(1).nullable(),
});

export type TodoInput = z.infer<typeof todoInputSchema>;

/** `users/{uid}/todos/{todoId}` 文件。 */
export const todoDocSchema = todoInputSchema.extend({
  done: z.boolean(),
  doneAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type TodoDoc = z.infer<typeof todoDocSchema>;

export type Todo = TodoDoc & { id: string };

export const listInputSchema = z.object({
  name: z.string().trim().min(1, "請輸入清單名稱").max(LIST_NAME_MAX, `名稱最多 ${LIST_NAME_MAX} 字`),
});

export type ListInput = z.infer<typeof listInputSchema>;

/** `users/{uid}/lists/{listId}` 文件。 */
export const listDocSchema = listInputSchema.extend({
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type ListDoc = z.infer<typeof listDocSchema>;

export type TodoList = ListDoc & { id: string };
