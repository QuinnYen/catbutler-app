import { applicationDefault, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { cookies } from "next/headers";
import { cache } from "react";

/** App Hosting（Firebase Hosting CDN）只會把名為 __session 的 cookie 傳到後端。 */
export const SESSION_COOKIE_NAME = "__session";

/** session cookie 效期（Firebase 允許 5 分鐘到 14 天）。 */
export const SESSION_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000;

function getAdminApp(): App {
  // App Hosting 執行環境提供預設憑證與專案 ID。
  return getApps().length > 0 ? getApp() : initializeApp({ credential: applicationDefault() });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export interface SessionUser {
  uid: string;
}

/**
 * 讀取 __session 並驗證，回傳登入者；沒有 cookie 或驗證失敗回傳 null。
 * 同一個請求內只驗證一次。
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const cookie = store.get(SESSION_COOKIE_NAME)?.value;
  if (!cookie) return null;
  try {
    const decoded = await getAdminAuth().verifySessionCookie(cookie);
    return { uid: decoded.uid };
  } catch {
    return null;
  }
});
