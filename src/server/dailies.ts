import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { checkInError } from "@/lib/daily-calc";
import { todayTaipei } from "@/lib/date";
import {
  ALL_WEEKDAYS,
  createDailyDocSchema,
  createDailyLogDocSchema,
  dailyInputSchema,
  dailyLogId,
} from "@/schemas/daily-input";
import { idSchema, type createDailyInputSchema, type updateDailyInputSchema } from "@/schemas/mcp";
import { getAdminDb } from "@/server/firestore";
import { ToolInputError, definedEntries, parseOrThrow, userCollection, writeAudit, type AuditContext } from "@/server/shared";

/**
 * 伺服器端的每日項目存取層（Admin SDK，繞過 Firestore 規則）。
 * 每個函式第一個參數都是 uid，路徑只由 users/{uid}/… 組成；呼叫端的 uid 只能來自已驗證的授權紀錄。
 * 輸入與 App 共用 daily-input.ts 的 schema，連續天數等計算共用 lib/daily-calc.ts。
 */

const timestamp = z.instanceof(Timestamp);
const dailyDocSchema = createDailyDocSchema(timestamp);
const logDocSchema = createDailyLogDocSchema(timestamp);

export type ServerDaily = z.infer<typeof dailyDocSchema> & { id: string };

const NOT_FOUND = "找不到這個每日項目";
const ARCHIVED = "這個每日項目已封存，請先還原";

type CreateDailyArgs = z.infer<typeof createDailyInputSchema>;
type UpdateDailyArgs = z.infer<typeof updateDailyInputSchema>;

export async function readDailies(uid: string): Promise<ServerDaily[]> {
  const snap = await userCollection(uid, "dailies").get();
  return snap.docs.map((doc) => ({ id: doc.id, ...dailyDocSchema.parse(doc.data()) }));
}

export async function readDaily(uid: string, id: string): Promise<ServerDaily | null> {
  const doc = await userCollection(uid, "dailies").doc(idSchema.parse(id)).get();
  return doc.exists ? { id: doc.id, ...dailyDocSchema.parse(doc.data()) } : null;
}

async function readDailyOrThrow(uid: string, id: string): Promise<ServerDaily> {
  const daily = await readDaily(uid, id);
  if (daily === null) throw new ToolInputError(NOT_FOUND);
  return daily;
}

/** sinceDate（含）之後的打卡：dailyId → 已打卡的日期。 */
export async function readDoneDates(uid: string, sinceDate: string): Promise<Map<string, Set<string>>> {
  const snap = await userCollection(uid, "dailyLogs").where("date", ">=", sinceDate).get();
  const done = new Map<string, Set<string>>();
  for (const doc of snap.docs) {
    const log = logDocSchema.parse(doc.data());
    const dates = done.get(log.dailyId) ?? new Set<string>();
    dates.add(log.date);
    done.set(log.dailyId, dates);
  }
  return done;
}

// ── 寫入（MCP 用）──

export async function createDaily(uid: string, args: CreateDailyArgs, audit: AuditContext): Promise<ServerDaily> {
  const input = parseOrThrow(dailyInputSchema, {
    note: "",
    weekdays: [...ALL_WEEKDAYS],
    startDate: todayTaipei(),
    ...definedEntries(args),
  });
  const ref = userCollection(uid, "dailies").doc();
  await getAdminDb().runTransaction(async (tx) => {
    tx.set(ref, {
      ...input,
      order: "",
      archivedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, uid, audit, ref.id, Object.keys(definedEntries(args)));
  });
  return readDailyOrThrow(uid, ref.id);
}

/** 只傳要改的欄位；與現有內容合併後整份重新驗證。已封存的不能修改。 */
export async function updateDaily(uid: string, args: UpdateDailyArgs, audit: AuditContext): Promise<ServerDaily> {
  const { id, ...rawPatch } = args;
  const patch = definedEntries(rawPatch);
  const ref = userCollection(uid, "dailies").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const current = parseOrThrow(dailyDocSchema, snap.data());
    if (current.archivedAt !== null) throw new ToolInputError(ARCHIVED);
    const merged = parseOrThrow(dailyInputSchema, { ...dailyInputSchema.parse(current), ...patch });
    tx.update(ref, { ...merged, updatedAt: FieldValue.serverTimestamp() });
    writeAudit(tx, uid, audit, id, Object.keys(patch));
  });
  return readDailyOrThrow(uid, id);
}

/**
 * 打卡或取消。冪等：已經是目標狀態就不改動。日期預設今天；最多補打卡到 7 天前，且那天必須有排程。
 */
export async function setDailyDone(
  uid: string,
  id: string,
  done: boolean,
  date: string | undefined,
  audit: AuditContext,
): Promise<ServerDaily> {
  const today = todayTaipei();
  const day = date ?? today;
  const ref = userCollection(uid, "dailies").doc(idSchema.parse(id));
  const logRef = userCollection(uid, "dailyLogs").doc(dailyLogId(idSchema.parse(id), day));
  await getAdminDb().runTransaction(async (tx) => {
    const [snap, logSnap] = await Promise.all([tx.get(ref), tx.get(logRef)]);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const daily = parseOrThrow(dailyDocSchema, snap.data());
    if (daily.archivedAt !== null) throw new ToolInputError(ARCHIVED);
    const problem = checkInError(daily, day, today);
    if (problem !== null) throw new ToolInputError(problem);
    let changed = false;
    if (done && !logSnap.exists) {
      tx.set(logRef, { dailyId: id, date: day, doneAt: FieldValue.serverTimestamp() });
      changed = true;
    } else if (!done && logSnap.exists) {
      tx.delete(logRef);
      changed = true;
    }
    writeAudit(tx, uid, audit, id, changed ? ["done"] : []);
  });
  return readDailyOrThrow(uid, id);
}

/** 封存或還原；已經是目標狀態就不改動。歷史打卡都保留。 */
export async function setDailyArchived(uid: string, id: string, archived: boolean, audit: AuditContext): Promise<ServerDaily> {
  const ref = userCollection(uid, "dailies").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const current = parseOrThrow(dailyDocSchema, snap.data());
    const changed = (current.archivedAt !== null) !== archived;
    if (changed) {
      tx.update(ref, {
        archivedAt: archived ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    writeAudit(tx, uid, audit, id, changed ? ["archivedAt"] : []);
  });
  return readDailyOrThrow(uid, id);
}
