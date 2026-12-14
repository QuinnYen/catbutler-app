import {
  Timestamp,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { handleConverter, userConverter } from "@/lib/converters";
import { HANDLE_REDIRECT_DAYS } from "@/schemas/handle";
import type { AppUser, HandleDoc, UserDoc } from "@/schemas/user";

export class HandleTakenError extends Error {
  constructor() {
    super("此 handle 已被使用");
    this.name = "HandleTakenError";
  }
}

export function userRef(db: Firestore, uid: string): DocumentReference<UserDoc> {
  return doc(db, "users", uid).withConverter(userConverter);
}

function handleRef(db: Firestore, handle: string): DocumentReference<HandleDoc> {
  return doc(db, "handles", handle).withConverter(handleConverter);
}

/** 登入後呼叫：第一次建立使用者文件，之後只在 Google 個人資料變動時同步。 */
export async function ensureUserDoc(db: Firestore, user: AppUser): Promise<void> {
  const ref = userRef(db, user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
      handle: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }
  const current = snap.data();
  if (
    current.displayName !== user.displayName ||
    current.email !== user.email ||
    current.photoURL !== user.photoURL
  ) {
    await updateDoc(doc(db, "users", user.uid), {
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
      updatedAt: serverTimestamp(),
    });
  }
}

/**
 * 設定或更換 handle，整個動作在同一個交易內完成：
 * 佔用新 handle、舊 handle 改為 30 天導向紀錄、更新使用者文件。
 */
export async function claimHandle(
  db: Firestore,
  uid: string,
  next: string,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef(db, uid));
    const current = userSnap.data()?.handle ?? null;
    if (current === next) return;

    const nextRef = handleRef(db, next);
    const nextSnap = await tx.get(nextRef);
    if (nextSnap.exists()) {
      const existing = nextSnap.data();
      const isMine = existing.uid === uid;
      const isExpired =
        existing.redirectTo !== null &&
        existing.expiresAt !== null &&
        existing.expiresAt.toMillis() <= Date.now();
      if (!isMine && !isExpired) throw new HandleTakenError();
    }

    if (current !== null) {
      const expiresAt = Timestamp.fromMillis(
        Date.now() + HANDLE_REDIRECT_DAYS * 24 * 60 * 60 * 1000,
      );
      tx.set(handleRef(db, current), {
        uid,
        redirectTo: next,
        expiresAt,
        updatedAt: serverTimestamp(),
      });
    }
    tx.set(nextRef, {
      uid,
      redirectTo: null,
      expiresAt: null,
      updatedAt: serverTimestamp(),
    });
    tx.update(doc(db, "users", uid), { handle: next, updatedAt: serverTimestamp() });
  });
}
