import { Timestamp, type CollectionReference } from "firebase-admin/firestore";
import { z } from "zod";
import { idSchema } from "@/schemas/mcp";
import { createListDocSchema, createTodoDocSchema } from "@/schemas/todo-input";
import { getAdminDb } from "@/server/firestore";

/**
 * 伺服器端的待辦存取層（Admin SDK，繞過 Firestore 規則）。
 * 每個函式第一個參數都是 uid，路徑只由 users/{uid}/… 組成；uid 與文件 id 先過 idSchema，
 * 不可能夾帶 "/" 改寫到別的集合。呼叫端的 uid 只能來自已驗證的授權紀錄。
 */

const timestamp = z.instanceof(Timestamp);
const todoDocSchema = createTodoDocSchema(timestamp);
const listDocSchema = createListDocSchema(timestamp);

export type ServerTodo = z.infer<typeof todoDocSchema> & { id: string };
export type ServerList = z.infer<typeof listDocSchema> & { id: string };

function userCollection(uid: string, name: "todos" | "lists"): CollectionReference {
  return getAdminDb().collection("users").doc(idSchema.parse(uid)).collection(name);
}

/** 該使用者的全部待辦（含已完成與垃圾桶）。App 也是一次全部讀入再篩選，這裡用同一套篩選邏輯。 */
export async function readTodos(uid: string): Promise<ServerTodo[]> {
  const snap = await userCollection(uid, "todos").get();
  return snap.docs.map((doc) => ({ id: doc.id, ...todoDocSchema.parse(doc.data()) }));
}

export async function readTodo(uid: string, id: string): Promise<ServerTodo | null> {
  const doc = await userCollection(uid, "todos").doc(idSchema.parse(id)).get();
  return doc.exists ? { id: doc.id, ...todoDocSchema.parse(doc.data()) } : null;
}

/** 分類，依建立時間由舊到新。 */
export async function readLists(uid: string): Promise<ServerList[]> {
  const snap = await userCollection(uid, "lists").get();
  return snap.docs
    .map((doc) => ({ id: doc.id, ...listDocSchema.parse(doc.data()) }))
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());
}
