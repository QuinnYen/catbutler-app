import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/session";

/** 伺服器端 Firestore（Admin SDK，繞過安全規則）。只有 src/server/ 可以使用，並且一律以 uid 限定路徑。 */
export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}
