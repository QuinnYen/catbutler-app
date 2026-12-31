import { randomBytes } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { toPublicTrip, type PublicTrip } from "@/lib/trip-public";
import { idSchema } from "@/schemas/mcp";
import {
  SHARE_GRACE_DAYS,
  createTripDocSchema,
  shareIdSchema,
  visibilitySchema,
  type Visibility,
} from "@/schemas/trip-input";
import { getAdminDb } from "@/server/firestore";
import { ToolInputError, userCollection, writeAudit, type AuditContext } from "@/server/shared";
import { inTrashNow, isGone } from "@/server/trips";

/**
 * 分享連結的伺服器端：`shares/{shareId}` 只有這裡（Admin SDK）能讀寫，安全規則一律拒絕客戶端。
 *
 * 連結的生命週期：
 * - 開啟（unlisted / public）：shares 文件與旅程文件的 visibility 同步，closedAt 為 null。
 * - 關閉（切回 private）：連結保留 SHARE_GRACE_DAYS 天，期間打開是「虛空」頁；7 天內重新開啟是同一條連結，並清掉 closedAt。
 * - 關閉超過 7 天：每日排程（scripts/purge-shares.mjs）刪除；重新開啟就會產生新連結。
 * - 重新產生連結：舊的立刻刪除。
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_MS = SHARE_GRACE_DAYS * DAY_MS;

/** sitemap 最多列這麼多筆，讀取量因此有固定上界。 */
export const SITEMAP_LIMIT = 500;

const timestamp = z.instanceof(Timestamp);
const tripDocSchema = createTripDocSchema(timestamp);

const shareDocSchema = z.object({
  uid: idSchema,
  tripId: idSchema,
  visibility: visibilitySchema,
  closedAt: timestamp.nullable(),
  updatedAt: timestamp,
});
type ShareDoc = z.infer<typeof shareDocSchema>;

const NOT_FOUND = "找不到這個旅程";
const IN_TRASH = "這個旅程在垃圾桶，請先還原";

export function shareUrl(shareId: string): string {
  return `${appOrigin()}/t/${shareId}`;
}

function sharesCollection() {
  return getAdminDb().collection("shares");
}

/** 128 位元亂數的 base64url，長度 22。 */
export function newShareId(): string {
  return randomBytes(16).toString("base64url");
}

/** 連結已關閉超過寬限期（排程尚未刪除也視同過期）。 */
function graceExpired(share: Pick<ShareDoc, "closedAt">, now: number): boolean {
  return share.closedAt !== null && share.closedAt.toMillis() + GRACE_MS <= now;
}

export interface SharingChange {
  /** 不傳代表不改可見度。 */
  visibility?: Visibility;
  showCosts?: boolean;
  /** true：舊連結立刻刪除；目前是開啟狀態就換成新連結。 */
  regenerate?: boolean;
}

export interface SharingState {
  visibility: Visibility;
  showCosts: boolean;
  /** 連結目前可用時才有值（關閉中的連結不回傳，避免被當成可分享的網址）。 */
  shareUrl: string | null;
  /** 關閉中的連結保留到何時；沒有則為 null。 */
  keptUntil: string | null;
}

/**
 * 修改旅程的分享設定，旅程文件與 shares 文件在同一個交易內一起寫。
 * 不改旅程的 updatedAt：分享設定不是內容變更，不應讓 edit_trip 的 baseUpdatedAt 失效。
 */
export async function setSharing(uid: string, tripId: string, change: SharingChange, audit: AuditContext | null): Promise<SharingState> {
  const tripRef = userCollection(uid, "trips").doc(idSchema.parse(tripId));
  return getAdminDb().runTransaction(async (tx): Promise<SharingState> => {
    const snap = await tx.get(tripRef);
    if (!snap.exists) throw new ToolInputError(NOT_FOUND);
    const trip = tripDocSchema.parse(snap.data());
    const now = Date.now();
    if (isGone(trip, now)) throw new ToolInputError(NOT_FOUND);
    if (inTrashNow(trip, now)) throw new ToolInputError(IN_TRASH);

    const oldRef = trip.shareId === null ? null : sharesCollection().doc(trip.shareId);
    const oldShare = oldRef === null ? null : await tx.get(oldRef);
    const share = oldShare?.exists ? shareDocSchema.parse(oldShare.data()) : null;

    const wanted = change.visibility ?? trip.visibility;
    const showCosts = change.showCosts ?? trip.showCosts;
    const fields = new Set<string>();
    if (change.visibility !== undefined && change.visibility !== trip.visibility) fields.add("visibility");
    if (showCosts !== trip.showCosts) fields.add("showCosts");

    let shareId = trip.shareId;
    let closedAt: Timestamp | null = share?.closedAt ?? null;
    let writeShare = false;
    const replace = change.regenerate === true || (share !== null && graceExpired(share, now));
    if (change.regenerate === true) fields.add("shareId");

    if (replace && oldRef !== null) {
      tx.delete(oldRef);
      shareId = null;
      closedAt = null;
    }
    if (wanted === "private") {
      if (shareId !== null && share !== null && closedAt === null) {
        closedAt = Timestamp.fromMillis(now);
        writeShare = true;
      }
    } else {
      if (shareId === null) {
        shareId = newShareId();
        fields.add("shareId");
      }
      closedAt = null;
      writeShare = share === null || replace || share.visibility !== wanted || share.closedAt !== null;
    }
    if (shareId !== null && writeShare) {
      tx.set(sharesCollection().doc(shareId), { uid, tripId, visibility: wanted, closedAt, updatedAt: Timestamp.fromMillis(now) });
    }
    tx.update(tripRef, { visibility: wanted, shareId, showCosts });
    if (audit !== null) writeAudit(tx, uid, audit, tripId, [...fields]);

    return {
      visibility: wanted,
      showCosts,
      shareUrl: wanted !== "private" && shareId !== null ? shareUrl(shareId) : null,
      keptUntil: wanted === "private" && closedAt !== null ? new Date(closedAt.toMillis() + GRACE_MS).toISOString() : null,
    };
  });
}

export interface SharedTrip {
  trip: PublicTrip;
  visibility: Exclude<Visibility, "private">;
  updatedAtMs: number;
}

/**
 * 公開頁的資料：先驗證連結格式（不對就不碰資料庫），再讀 shares、旅程與擁有者各一次。
 * 連結不存在、已關閉、旅程在垃圾桶或已刪除都回傳 null（頁面顯示「虛空」）。
 */
export async function readSharedTrip(rawShareId: string): Promise<SharedTrip | null> {
  const parsed = shareIdSchema.safeParse(rawShareId);
  if (!parsed.success) return null;
  const shareSnap = await sharesCollection().doc(parsed.data).get();
  if (!shareSnap.exists) return null;
  const share = shareDocSchema.parse(shareSnap.data());
  if (share.visibility === "private") return null;
  const db = getAdminDb();
  const [tripSnap, userSnap] = await db.getAll(userCollection(share.uid, "trips").doc(share.tripId), db.collection("users").doc(share.uid));
  if (!tripSnap.exists || !userSnap.exists) return null;
  const trip = tripDocSchema.parse(tripSnap.data());
  // 以旅程文件為準：分享狀態不同步、在垃圾桶或已到期都不顯示。
  if (trip.shareId !== parsed.data || trip.visibility === "private" || trip.purgeAt !== null) return null;
  const handle = z.object({ handle: z.string().nullable() }).parse(userSnap.data()).handle;
  return {
    trip: toPublicTrip(trip, handle ?? ""),
    visibility: share.visibility,
    updatedAtMs: trip.updatedAt.toMillis(),
  };
}

export interface PublicShareEntry {
  shareId: string;
  updatedAtMs: number;
}

/** sitemap 用：公開的連結，最多 SITEMAP_LIMIT 筆。 */
export async function listPublicShares(): Promise<PublicShareEntry[]> {
  const snap = await sharesCollection().where("visibility", "==", "public").limit(SITEMAP_LIMIT).get();
  return snap.docs.map((doc) => ({ shareId: doc.id, updatedAtMs: shareDocSchema.parse(doc.data()).updatedAt.toMillis() }));
}
