import { applicationDefault, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

/** App Hosting（Firebase Hosting CDN）只會把名為 __session 的 cookie 傳到後端。 */
export const SESSION_COOKIE_NAME = "__session";

/** session cookie 效期（Firebase 允許 5 分鐘到 14 天）。 */
export const SESSION_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000;

export function getAdminApp(): App {
  // App Hosting 執行環境提供預設憑證與專案 ID。
  return getApps().length > 0 ? getApp() : initializeApp({ credential: applicationDefault() });
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export interface SessionUser {
  uid: string;
}

/** 驗證 __session cookie 的值；沒有 cookie 或驗證失敗回傳 null。 */
export async function verifySessionCookie(cookie: string | undefined): Promise<SessionUser | null> {
  if (!cookie) return null;
  try {
    const decoded = await getAdminAuth().verifySessionCookie(cookie);
    return { uid: decoded.uid };
  } catch {
    return null;
  }
}
