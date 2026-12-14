import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { firebaseConfigSchema } from "@/schemas/firebase-config";

function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) return getApp();
  const raw = process.env.NEXT_PUBLIC_FIREBASE_CONFIG;
  if (!raw) {
    throw new Error("缺少 FIREBASE_WEBAPP_CONFIG：請在 .env.local 設定（見 README）");
  }
  return initializeApp(firebaseConfigSchema.parse(JSON.parse(raw)));
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp());
}

let db: Firestore | null = null;

/** 只在瀏覽器呼叫。啟用 IndexedDB 持久化快取：再次開啟時資料先從本機顯示，再與伺服器同步。 */
export function getDb(): Firestore {
  db ??= initializeFirestore(getFirebaseApp(), {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  return db;
}
