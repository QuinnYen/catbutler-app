import { FieldValue, Timestamp, type CollectionReference, type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import { idSchema, type createTodoInputSchema, type updateTodoInputSchema } from "@/schemas/mcp";
import {
  TRASH_DAYS,
  createListDocSchema,
  createTodoDocSchema,
  listInputSchema,
  todoFieldsSchema,
  todoInputSchema,
  type ListInput,
  type TodoInput,
} from "@/schemas/todo-input";
import { getAdminDb } from "@/server/firestore";

/**
 * 伺服器端的待辦存取層（Admin SDK，繞過 Firestore 規則）。
 * 每個函式第一個參數都是 uid，路徑只由 users/{uid}/… 組成；uid 與文件 id 先過 idSchema，
 * 不可能夾帶 "/" 改寫到別的集合。呼叫端的 uid 只能來自已驗證的授權紀錄。
 */

const timestamp = z.instanceof(Timestamp);
const todoDocSchema = createTodoDocSchema(timestamp);
const listDocSchema = createListDocSchema(timestamp);

type TodoDoc = z.infer<typeof todoDocSchema>;
export type ServerTodo = TodoDoc & { id: string };
export type ServerList = z.infer<typeof listDocSchema> & { id: string };

function userCollection(uid: string, name: "todos" | "lists" | "mcpActivity"): CollectionReference {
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

// ── 寫入（MCP 用）──

/** 可預期的輸入錯誤（找不到、驗證失敗）；訊息會直接回給 Claude。 */
export class ToolInputError extends Error {}

/** 稽核紀錄的來源：哪個授權、哪個 client、哪個 tool。 */
export interface AuditContext {
  grantId: string;
  clientHost: string;
  tool: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const AUDIT_DAYS = 30;
const NOT_FOUND_TODO = "找不到這筆待辦";
const NOT_FOUND_LIST = "找不到這個分類";

/** 稽核紀錄只存欄位名稱，不存內容；與寫入在同一個交易，到期由 TTL 清除。 */
function writeAudit(tx: Transaction, uid: string, audit: AuditContext, targetId: string, fields: readonly string[]): void {
  tx.set(userCollection(uid, "mcpActivity").doc(), {
    at: FieldValue.serverTimestamp(),
    grantId: audit.grantId,
    clientHost: audit.clientHost,
    tool: audit.tool,
    targetId,
    fields: [...fields],
    expiresAt: Timestamp.fromMillis(Date.now() + AUDIT_DAYS * DAY_MS),
  });
}

function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join(".") || "輸入"}：${issue.message}`).join("；");
}

function parseOrThrow<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new ToolInputError(formatIssues(result.error));
  return result.data;
}

/** 只保留有給值的欄位（undefined 代表沒傳）。 */
function definedEntries<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<T>;
}

function inTrashNow(todo: { purgeAt: Timestamp | null }, now: number): boolean {
  return todo.purgeAt !== null && todo.purgeAt.toMillis() > now;
}

/** 到期自動刪除的時間已過，只是 TTL 還沒清掉：視同不存在。 */
function isGone(todo: { purgeAt: Timestamp | null }, now: number): boolean {
  return todo.purgeAt !== null && todo.purgeAt.toMillis() <= now;
}

async function requireList(tx: Transaction, uid: string, listId: string): Promise<void> {
  const snap = await tx.get(userCollection(uid, "lists").doc(idSchema.parse(listId)));
  if (!snap.exists) throw new ToolInputError(NOT_FOUND_LIST);
}

async function readTodoOrThrow(uid: string, id: string): Promise<ServerTodo> {
  const todo = await readTodo(uid, id);
  if (todo === null) throw new ToolInputError(NOT_FOUND_TODO);
  return todo;
}

type CreateTodoArgs = z.infer<typeof createTodoInputSchema>;
type UpdateTodoArgs = z.infer<typeof updateTodoInputSchema>;

const TODO_DEFAULTS: TodoInput = {
  title: "",
  note: "",
  dueDate: null,
  dueTime: null,
  location: "",
  repeat: null,
  reminders: [],
  listId: null,
  important: false,
};

export async function createTodo(uid: string, args: CreateTodoArgs, audit: AuditContext): Promise<ServerTodo> {
  const input = parseOrThrow(todoInputSchema, { ...TODO_DEFAULTS, ...definedEntries(args) });
  const ref = userCollection(uid, "todos").doc();
  await getAdminDb().runTransaction(async (tx) => {
    if (input.listId !== null) await requireList(tx, uid, input.listId);
    tx.set(ref, {
      ...input,
      order: "",
      purgeAt: null,
      done: false,
      doneAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, uid, audit, ref.id, Object.keys(definedEntries(args)));
  });
  return readTodoOrThrow(uid, ref.id);
}

/** 只傳要改的欄位；與現有內容合併後整份重新驗證（例如清掉日期時，重複與提醒也必須一併清掉）。 */
export async function updateTodo(uid: string, args: UpdateTodoArgs, audit: AuditContext): Promise<ServerTodo> {
  const { id, ...rawPatch } = args;
  const patch = definedEntries(rawPatch);
  const ref = userCollection(uid, "todos").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    if (!snap.exists) throw new ToolInputError(NOT_FOUND_TODO);
    const current = parseOrThrow(todoDocSchema, snap.data());
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND_TODO);
    if (inTrashNow(current, now)) throw new ToolInputError("這筆待辦在垃圾桶，請先還原");
    const merged = parseOrThrow(todoInputSchema, { ...todoFieldsSchema.parse(current), ...patch });
    if (patch.listId !== undefined && patch.listId !== null && patch.listId !== current.listId) {
      await requireList(tx, uid, patch.listId);
    }
    tx.update(ref, { ...merged, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, uid, audit, id, Object.keys(patch));
  });
  return readTodoOrThrow(uid, id);
}

/** 完成狀態已經是目標值時不改動（冪等，不會重設完成時間）。 */
export async function setTodoDone(uid: string, id: string, done: boolean, audit: AuditContext): Promise<ServerTodo> {
  return changeTodo(uid, id, audit, ["done"], (current, now) => {
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND_TODO);
    if (inTrashNow(current, now)) throw new ToolInputError("這筆待辦在垃圾桶，請先還原");
    if (current.done === done) return null;
    return { done, doneAt: done ? FieldValue.serverTimestamp() : null, updatedAt: FieldValue.serverTimestamp() };
  });
}

/** 丟進垃圾桶，保留 TRASH_DAYS 天；已在垃圾桶的不改動。 */
export async function trashTodo(uid: string, id: string, audit: AuditContext): Promise<ServerTodo> {
  return changeTodo(uid, id, audit, ["purgeAt"], (current, now) => {
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND_TODO);
    if (inTrashNow(current, now)) return null;
    return { purgeAt: Timestamp.fromMillis(now + TRASH_DAYS * DAY_MS), updatedAt: FieldValue.serverTimestamp() };
  });
}

/** 從垃圾桶還原；本來就不在垃圾桶的不改動。 */
export async function restoreTodo(uid: string, id: string, audit: AuditContext): Promise<ServerTodo> {
  return changeTodo(uid, id, audit, ["purgeAt"], (current, now) => {
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND_TODO);
    if (!inTrashNow(current, now)) return null;
    return { purgeAt: null, updatedAt: FieldValue.serverTimestamp() };
  });
}

/** 讀取、決定要改什麼（null＝不用改）、寫入與稽核，同在一個交易。 */
async function changeTodo(
  uid: string,
  id: string,
  audit: AuditContext,
  fields: readonly string[],
  decide: (current: TodoDoc, now: number) => Record<string, unknown> | null,
): Promise<ServerTodo> {
  const ref = userCollection(uid, "todos").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND_TODO);
    const update = decide(parseOrThrow(todoDocSchema, snap.data()), Date.now());
    if (update !== null) tx.update(ref, update);
    writeAudit(tx, uid, audit, id, update === null ? [] : fields);
  });
  return readTodoOrThrow(uid, id);
}

export async function createList(uid: string, input: ListInput, audit: AuditContext): Promise<ServerList> {
  const data = parseOrThrow(listInputSchema, input);
  const ref = userCollection(uid, "lists").doc();
  await getAdminDb().runTransaction(async (tx) => {
    tx.set(ref, { ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, uid, audit, ref.id, ["name"]);
  });
  return readListOrThrow(uid, ref.id);
}

export async function renameList(uid: string, id: string, input: ListInput, audit: AuditContext): Promise<ServerList> {
  const data = parseOrThrow(listInputSchema, input);
  const ref = userCollection(uid, "lists").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    if (!(await tx.get(ref)).exists) throw new ToolInputError(NOT_FOUND_LIST);
    tx.update(ref, { ...data, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, uid, audit, id, ["name"]);
  });
  return readListOrThrow(uid, id);
}

async function readListOrThrow(uid: string, id: string): Promise<ServerList> {
  const doc = await userCollection(uid, "lists").doc(idSchema.parse(id)).get();
  if (!doc.exists) throw new ToolInputError(NOT_FOUND_LIST);
  return { id: doc.id, ...listDocSchema.parse(doc.data()) };
}
