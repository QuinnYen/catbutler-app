import { FieldValue, Timestamp, type CollectionReference, type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import { idSchema } from "@/schemas/mcp";
import { getAdminDb } from "@/server/firestore";

/**
 * 伺服器端各資料層（待辦、每日項目）共用的小工具。
 * 路徑只由 users/{uid}/… 組成；uid 先過 idSchema，不可能夾帶 "/" 改寫到別的集合。
 */

export type UserCollectionName = "todos" | "lists" | "dailies" | "dailyLogs" | "trips" | "mcpActivity";

export function userCollection(uid: string, name: UserCollectionName): CollectionReference {
  return getAdminDb().collection("users").doc(idSchema.parse(uid)).collection(name);
}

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

/** 稽核紀錄只存欄位名稱，不存內容；與寫入在同一個交易，到期由 TTL 清除。 */
export function writeAudit(tx: Transaction, uid: string, audit: AuditContext, targetId: string, fields: readonly string[]): void {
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

export function parseOrThrow<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new ToolInputError(formatIssues(result.error));
  return result.data;
}

/** 只保留有給值的欄位（undefined 代表沒傳）。 */
export function definedEntries<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<T>;
}
