import { NextResponse } from "next/server";
import { createSessionBodySchema } from "@/schemas/session";
import {
  getAdminAuth,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_MS,
} from "@/lib/session";

/** 建立 session 要求剛完成登入，超過這段時間的 ID token 不接受。 */
const MAX_AUTH_AGE_SECONDS = 5 * 60;

const cookieBase = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

/** 以剛登入的 ID token 換 session cookie。 */
export async function POST(request: Request): Promise<NextResponse> {
  const parsed = createSessionBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const auth = getAdminAuth();
  try {
    const decoded = await auth.verifyIdToken(parsed.data.idToken);
    if (Date.now() / 1000 - decoded.auth_time > MAX_AUTH_AGE_SECONDS) {
      return NextResponse.json({ error: "recent_sign_in_required" }, { status: 401 });
    }
    const cookie = await auth.createSessionCookie(parsed.data.idToken, {
      expiresIn: SESSION_MAX_AGE_MS,
    });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE_NAME, cookie, {
      ...cookieBase,
      maxAge: SESSION_MAX_AGE_MS / 1000,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
}

/** 登出：清除 session cookie。 */
export function DELETE(): NextResponse {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", { ...cookieBase, maxAge: 0 });
  return response;
}
