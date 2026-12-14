import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/session";

/**
 * 登入守門（取代原本 layout 與 login 頁的伺服器端驗證，讓頁面可以是靜態的）：
 * - /app/*：沒有有效 session cookie 就導回 /login。
 * - /login：已登入就進 /app。
 * 頁面本身不含任何使用者資料，資料由瀏覽器依 Firestore 規則讀取。
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const signedIn = (await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value)) !== null;
  const isLogin = request.nextUrl.pathname === "/login";
  if (isLogin && signedIn) return NextResponse.redirect(new URL("/app", request.url));
  if (!isLogin && !signedIn) return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/login", "/app/:path*"],
};
