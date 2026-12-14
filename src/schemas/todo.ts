import { Timestamp } from "firebase/firestore";
import { z } from "zod";
import { createListDocSchema, createTodoDocSchema } from "@/schemas/todo-input";

/** 瀏覽器端（firebase/firestore）的文件 schema。欄位定義在 todo-input.ts，伺服器端共用同一份。 */
const timestampSchema = z.instanceof(Timestamp);

export const todoDocSchema = createTodoDocSchema(timestampSchema);

export type TodoDoc = z.infer<typeof todoDocSchema>;

export type Todo = TodoDoc & { id: string };

export const listDocSchema = createListDocSchema(timestampSchema);

export type ListDoc = z.infer<typeof listDocSchema>;

export type TodoList = ListDoc & { id: string };
