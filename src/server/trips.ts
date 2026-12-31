import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { issuesFromZod, issuesPayload, type TripIssue, type TripWarning } from "@/lib/trip-issues";
import { applyTripOps, newItemFromInput } from "@/lib/trip-ops";
import { tripWarnings } from "@/lib/trip-warnings";
import { idSchema } from "@/schemas/mcp";
import type { CreateTripArgs, EditTripArgs } from "@/schemas/mcp-trip";
import { TRASH_DAYS } from "@/schemas/todo-input";
import { TRIP_MAX_TRIPS, createTripDocSchema, tripInputSchema, type TripInput } from "@/schemas/trip-input";
import { getAdminDb } from "@/server/firestore";
import { ToolInputError, userCollection, writeAudit, type AuditContext } from "@/server/shared";

/**
 * 伺服器端的旅程存取層（Admin SDK，繞過 Firestore 規則）。
 * 每個函式第一個參數都是 uid，路徑只由 users/{uid}/… 組成；uid 只能來自已驗證的授權紀錄。
 * 輸入與 App 共用 trip-input.ts 的 schema；寫入一律「整份驗證，全有或全無」。
 * 分享設定（visibility、shareId）不在這裡：只有分享 API 能改（P3c），這裡的寫入都不碰它們。
 */

const timestamp = z.instanceof(Timestamp);
const tripDocSchema = createTripDocSchema(timestamp);

export type ServerTrip = z.infer<typeof tripDocSchema> & { id: string };

const NOT_FOUND = "找不到這個旅程";
const IN_TRASH = "這個旅程在垃圾桶，請先還原";
const STALE = "旅程在你讀取之後被修改過（可能是使用者在 App 裡改了），請重新 get_trip 再編輯";
const DAY_MS = 24 * 60 * 60 * 1000;

/** 列表最多讀這麼多筆：總數上限加上一點垃圾桶內尚未清掉的餘裕。讀取量因此有固定上界。 */
const READ_LIMIT = TRIP_MAX_TRIPS + 10;

export function inTrashNow(trip: { purgeAt: Timestamp | null }, now: number): boolean {
  return trip.purgeAt !== null && trip.purgeAt.toMillis() > now;
}

/** 到期自動刪除的時間已過，只是 TTL 還沒清掉：視同不存在。 */
export function isGone(trip: { purgeAt: Timestamp | null }, now: number): boolean {
  return trip.purgeAt !== null && trip.purgeAt.toMillis() <= now;
}

export function tripAppUrl(id: string): string {
  return `${appOrigin()}/app/trips?id=${id}`;
}

/** 驗證失敗：整批問題以 JSON 回給 Claude（路徑、錯誤碼、訊息、修正提示）。 */
function failWith(issues: readonly TripIssue[]): never {
  throw new ToolInputError(JSON.stringify(issuesPayload(issues)));
}

function parseTrip(candidate: unknown): TripInput {
  const result = tripInputSchema.safeParse(candidate);
  if (!result.success) failWith(issuesFromZod(result.error));
  return result.data;
}

export async function readTrips(uid: string): Promise<ServerTrip[]> {
  const snap = await userCollection(uid, "trips").orderBy("updatedAt", "desc").limit(READ_LIMIT).get();
  return snap.docs.map((doc) => ({ id: doc.id, ...tripDocSchema.parse(doc.data()) }));
}

export async function readTrip(uid: string, id: string): Promise<ServerTrip | null> {
  const doc = await userCollection(uid, "trips").doc(idSchema.parse(id)).get();
  return doc.exists ? { id: doc.id, ...tripDocSchema.parse(doc.data()) } : null;
}

async function readTripOrThrow(uid: string, id: string): Promise<ServerTrip> {
  const trip = await readTrip(uid, id);
  if (trip === null || isGone(trip, Date.now())) throw new ToolInputError(NOT_FOUND);
  return trip;
}

export interface WriteResult {
  trip: ServerTrip;
  warnings: TripWarning[];
}

/**
 * 新增一個私人旅程（整份驗證過的內容）。總數上限在交易內檢查；audit 為 null 時不寫稽核（App 端的操作）。
 * 永遠建立為 private，分享設定只有 shares.ts 能改。
 */
export async function insertTrip(
  uid: string,
  input: TripInput,
  auditInfo: { audit: AuditContext; fields: readonly string[] } | null,
): Promise<string> {
  const col = userCollection(uid, "trips");
  const ref = col.doc();
  await getAdminDb().runTransaction(async (tx) => {
    const { count } = (await tx.get(col.count())).data();
    if (count >= TRIP_MAX_TRIPS) {
      throw new ToolInputError(`旅程已達 ${TRIP_MAX_TRIPS} 個上限（含垃圾桶內的），請先到垃圾桶永久刪除不要的旅程`);
    }
    tx.set(ref, {
      ...input,
      visibility: "private",
      shareId: null,
      purgeAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (auditInfo !== null) writeAudit(tx, uid, auditInfo.audit, ref.id, auditInfo.fields);
  });
  return ref.id;
}

/** 整份匯入。永遠建立為 private；每個使用者最多 TRIP_MAX_TRIPS 個。 */
export async function createTrip(uid: string, args: CreateTripArgs, audit: AuditContext): Promise<WriteResult> {
  const input = parseTrip({
    title: args.title,
    destination: args.destination ?? "",
    summary: args.summary ?? "",
    startDate: args.startDate ?? null,
    currency: args.currency ?? "TWD",
    color: args.color ?? "mint",
    showCosts: false,
    days: args.days.map((day) => ({
      title: day.title ?? "",
      note: day.note ?? "",
      items: (day.items ?? []).map(newItemFromInput),
    })),
  });
  const id = await insertTrip(uid, input, { audit, fields: Object.keys(args) });
  return { trip: await readTripOrThrow(uid, id), warnings: tripWarnings(input) };
}

/**
 * 批次編輯：在單一交易內比對 baseUpdatedAt、依序套用操作、整份驗證、寫入與稽核。
 * 任何操作或最後的驗證有問題就整批不寫入。垃圾桶內的不能修改。
 */
export async function editTrip(uid: string, args: EditTripArgs, audit: AuditContext): Promise<WriteResult> {
  const baseMs = Date.parse(args.baseUpdatedAt);
  if (Number.isNaN(baseMs)) failWith([{ path: "baseUpdatedAt", code: "invalid_value", message: "baseUpdatedAt 必須是 get_trip 回傳的 updatedAt", hint: "請先 get_trip 取得最新的 updatedAt" }]);
  const ref = userCollection(uid, "trips").doc(idSchema.parse(args.id));
  let applied: TripInput | null = null;
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const current = tripDocSchema.parse(snap.data());
    const now = Date.now();
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND);
    if (inTrashNow(current, now)) throw new ToolInputError(IN_TRASH);
    if (current.updatedAt.toMillis() !== baseMs) throw new ToolInputError(STALE);
    const { trip: next, issues } = applyTripOps(tripInputSchema.parse(current), args.ops);
    if (issues.length > 0) failWith(issues);
    const parsed = parseTrip(next);
    tx.update(ref, {
      title: parsed.title,
      destination: parsed.destination,
      summary: parsed.summary,
      startDate: parsed.startDate,
      currency: parsed.currency,
      color: parsed.color,
      days: parsed.days,
      updatedAt: FieldValue.serverTimestamp(),
    });
    writeAudit(tx, uid, audit, args.id, [...new Set(args.ops.map((op) => op.op))]);
    applied = parsed;
  });
  const trip = await readTripOrThrow(uid, args.id);
  return { trip, warnings: tripWarnings(applied ?? trip) };
}

/** 丟進垃圾桶，保留 TRASH_DAYS 天；已在垃圾桶的不改動。 */
export async function trashTrip(uid: string, id: string, audit: AuditContext): Promise<ServerTrip> {
  return changeTrip(uid, id, audit, (current, now) =>
    inTrashNow(current, now) ? null : { purgeAt: Timestamp.fromMillis(now + TRASH_DAYS * DAY_MS), updatedAt: FieldValue.serverTimestamp() },
  );
}

/** 從垃圾桶還原；本來就不在垃圾桶的不改動。 */
export async function restoreTrip(uid: string, id: string, audit: AuditContext): Promise<ServerTrip> {
  return changeTrip(uid, id, audit, (current, now) =>
    inTrashNow(current, now) ? { purgeAt: null, updatedAt: FieldValue.serverTimestamp() } : null,
  );
}

async function changeTrip(
  uid: string,
  id: string,
  audit: AuditContext,
  decide: (current: z.infer<typeof tripDocSchema>, now: number) => Record<string, unknown> | null,
): Promise<ServerTrip> {
  const ref = userCollection(uid, "trips").doc(idSchema.parse(id));
  await getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const current = tripDocSchema.parse(snap.data());
    const now = Date.now();
    if (isGone(current, now)) throw new ToolInputError(NOT_FOUND);
    const update = decide(current, now);
    if (update !== null) tx.update(ref, update);
    writeAudit(tx, uid, audit, id, update === null ? [] : ["purgeAt"]);
  });
  return readTripOrThrow(uid, id);
}
