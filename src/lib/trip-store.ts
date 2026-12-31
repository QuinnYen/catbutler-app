import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type CollectionReference,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { tripConverter } from "@/lib/converters";
import type { Trip, TripDoc } from "@/schemas/trip";
import type { TripDay, TripInput, TripMeta } from "@/schemas/trip-input";
import { TRASH_DAYS } from "@/schemas/todo-input";

function tripsCol(db: Firestore, uid: string): CollectionReference<TripDoc> {
  return collection(db, "users", uid, "trips").withConverter(tripConverter);
}

function tripRef(db: Firestore, uid: string, id: string) {
  return doc(db, "users", uid, "trips", id);
}

export function subscribeTrips(
  db: Firestore,
  uid: string,
  onData: (trips: Trip[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    tripsCol(db, uid),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

/**
 * 寫入函式都是樂觀的（同待辦）：written 在伺服器確認後完成，被拒絕時本機自動還原。
 * 新旅程一律是 private；分享設定只能走伺服器 API（P3c）。
 */
export function createTrip(db: Firestore, uid: string, input: TripInput): { id: string; written: Promise<void> } {
  const ref = doc(tripsCol(db, uid));
  const written = setDoc(ref, {
    ...input,
    visibility: "private",
    shareId: null,
    purgeAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, written };
}

/** 只改旅程本身的欄位，不動天與項目。 */
export function updateTripMeta(db: Firestore, uid: string, id: string, meta: TripMeta): Promise<void> {
  return updateDoc(tripRef(db, uid, id), { ...meta, updatedAt: serverTimestamp() });
}

/** 整份天與項目覆寫（單一文件）；呼叫端先用 tripDaysSchema 驗證過。 */
export function saveTripDays(db: Firestore, uid: string, id: string, days: readonly TripDay[]): Promise<void> {
  return updateDoc(tripRef(db, uid, id), { days, updatedAt: serverTimestamp() });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 刪除＝丟進垃圾桶；到期後由 Firestore TTL 永久刪除（規則容許一天的時鐘誤差）。 */
export function trashTrip(db: Firestore, uid: string, id: string): Promise<void> {
  return updateDoc(tripRef(db, uid, id), {
    purgeAt: Timestamp.fromMillis(Date.now() + TRASH_DAYS * DAY_MS),
    updatedAt: serverTimestamp(),
  });
}

export function restoreTrip(db: Firestore, uid: string, id: string): Promise<void> {
  return updateDoc(tripRef(db, uid, id), { purgeAt: null, updatedAt: serverTimestamp() });
}

/** 永久刪除（只用在垃圾桶內）。旅程是單一文件，沒有附屬資料。 */
export function deleteTrip(db: Firestore, uid: string, id: string): Promise<void> {
  return deleteDoc(tripRef(db, uid, id));
}

export async function emptyTripTrash(db: Firestore, uid: string, ids: readonly string[]): Promise<void> {
  await Promise.all(ids.map((id) => deleteTrip(db, uid, id)));
}
