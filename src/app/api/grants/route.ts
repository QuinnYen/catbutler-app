import type { NextRequest } from "next/server";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/session";
import { NO_STORE } from "@/server/oauth/http";
import { listGrants, revokeGrant } from "@/server/oauth/store";

export const dynamic = "force-dynamic";

const revokeBodySchema = z.object({ id: z.string().regex(/^[A-Za-z0-9]{1,128}$/) });

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** 設定頁：列出目前登入使用者授權過的應用程式。 */
export async function GET(request: NextRequest): Promise<Response> {
  const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session === null) return json({ error: "unauthorized" }, 401);
  return json({ grants: await listGrants(session.uid) });
}

/** 設定頁：撤銷一筆授權。只能撤銷自己的；來源必須是本站。 */
export async function DELETE(request: NextRequest): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== appOrigin()) return json({ error: "forbidden" }, 403);
  const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session === null) return json({ error: "unauthorized" }, 401);
  const body = revokeBodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: "invalid_request" }, 400);
  if (!(await revokeGrant(session.uid, body.data.id))) return json({ error: "not_found" }, 404);
  return json({ ok: true });
}
