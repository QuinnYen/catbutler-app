import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { dailyConverter, dailyLogConverter } from "@/lib/converters";
import type { Daily, DailyDoc, DailyLogDoc } from "@/schemas/daily";
import { dailyLogId, type DailyInput } from "@/schemas/daily-input";
import { TRASH_DAYS } from "@/schemas/todo-input";

/** Firestore 單一 batch 上限為 500 筆，這裡留餘裕。 */
const BATCH_SIZE = 400;

function dailiesCol(db: Firestore, uid: string): CollectionReference<DailyDoc> {
  return collection(db, "users", uid, "dailies").withConverter(dailyConverter);
}

function logsCol(db: Firestore, uid: string): CollectionReference<DailyLogDoc> {
  return collection(db, "users", uid, "dailyLogs").withConverter(dailyLogConverter);
}

export function subscribeDailies(
  db: Firestore,
  uid: string,
  onData: (dailies: Daily[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    dailiesCol(db, uid),
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    onError,
  );
}

/** 只監聽 sinceDate（含）之後的打卡，連續天數只需要這個範圍。 */
export function subscribeDailyLogs(
  db: Firestore,
  uid: string,
  sinceDate: string,
  onData: (logs: DailyLogDoc[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(logsCol(db, uid), where("date", ">=", sinceDate)),
    (snap) => onData(snap.docs.map((d) => d.data())),
    onError,
  );
}

/** 寫入函式都是樂觀的（同待辦）：回傳的 Promise 在伺服器確認後完成，被拒絕時本機自動還原。 */
export function createDaily(db: Firestore, uid: string, input: DailyInput): Promise<void> {
  return setDoc(doc(dailiesCol(db, uid)), {
    ...input,
    order: "",
    purgeAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function updateDaily(db: Firestore, uid: string, id: string, input: DailyInput): Promise<void> {
  return updateDoc(doc(db, "users", uid, "dailies", id), { ...input, updatedAt: serverTimestamp() });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 刪除＝丟進垃圾桶；到期後由 Firestore TTL 永久刪除（規則容許一天的時鐘誤差）。 */
export function trashDaily(db: Firestore, uid: string, id: string): Promise<void> {
  return updateDoc(doc(db, "users", uid, "dailies", id), {
    purgeAt: Timestamp.fromMillis(Date.now() + TRASH_DAYS * DAY_MS),
    updatedAt: serverTimestamp(),
  });
}

export function restoreDaily(db: Firestore, uid: string, id: string): Promise<void> {
  return updateDoc(doc(db, "users", uid, "dailies", id), { purgeAt: null, updatedAt: serverTimestamp() });
}

/** 打卡或取消打卡：文件 id 固定為 `{dailyId}_{date}`，重複打卡只會更新同一筆。 */
export function setDailyDone(
  db: Firestore,
  uid: string,
  dailyId: string,
  date: string,
  done: boolean,
): Promise<void> {
  const ref = doc(logsCol(db, uid), dailyLogId(dailyId, date));
  return done ? setDoc(ref, { dailyId, date, doneAt: serverTimestamp() }) : deleteDoc(ref);
}

/** 手動排序：只寫入順序有變的項目。 */
export async function setDailyOrders(
  db: Firestore,
  uid: string,
  orders: ReadonlyArray<{ id: string; order: string }>,
): Promise<void> {
  const commits: Promise<void>[] = [];
  for (let i = 0; i < orders.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const { id, order } of orders.slice(i, i + BATCH_SIZE)) {
      batch.update(doc(db, "users", uid, "dailies", id), { order, updatedAt: serverTimestamp() });
    }
    commits.push(batch.commit());
  }
  await Promise.all(commits);
}

/**
 * 永久刪除（只用在垃圾桶內）：連同全部打卡歷史。歷史可能比監聽範圍更久，所以向伺服器查，先刪打卡、最後才刪項目本身。
 */
export async function deleteDaily(db: Firestore, uid: string, id: string): Promise<void> {
  const logs = await getDocs(query(logsCol(db, uid), where("dailyId", "==", id)));
  for (let i = 0; i < logs.docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of logs.docs.slice(i, i + BATCH_SIZE)) batch.delete(d.ref);
    await batch.commit();
  }
  await deleteDoc(doc(db, "users", uid, "dailies", id));
}

/** 清空垃圾桶：永久刪除指定的項目（連同各自的打卡歷史）。 */
export async function emptyDailyTrash(db: Firestore, uid: string, ids: readonly string[]): Promise<void> {
  for (const id of ids) await deleteDaily(db, uid, id);
}
