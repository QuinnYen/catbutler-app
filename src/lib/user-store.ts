import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { userConverter } from "@/lib/converters";
import { SIGNATURE_MAX } from "@/schemas/signature";
import type { AppUser, UserDoc } from "@/schemas/user";

export function userRef(db: Firestore, uid: string): DocumentReference<UserDoc> {
  return doc(db, "users", uid).withConverter(userConverter);
}

/** 第一次登入的署名：Google 名稱，沒有就用信箱帳號。 */
function defaultSignature(user: AppUser): string {
  const source = user.displayName?.trim() || user.email?.split("@")[0] || "貓管家使用者";
  let result = "";
  for (const char of source) {
    if (result.length + char.length > SIGNATURE_MAX) break;
    result += char;
  }
  return result.trim();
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
      handle: defaultSignature(user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }
  const current = snap.data();
  // 早期帳號可能還沒有署名。
  const handle = current.handle ?? defaultSignature(user);
  if (
    current.handle !== handle ||
    current.displayName !== user.displayName ||
    current.email !== user.email ||
    current.photoURL !== user.photoURL
  ) {
    await updateDoc(doc(db, "users", user.uid), {
      displayName: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
      handle,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function saveSignature(db: Firestore, uid: string, signature: string): Promise<void> {
  await updateDoc(doc(db, "users", uid), { handle: signature, updatedAt: serverTimestamp() });
}
