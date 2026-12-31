import type { NextRequest } from "next/server";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/session";
import { shareIdSchema } from "@/schemas/trip-input";
import { NO_STORE } from "@/server/oauth/http";
import { ToolInputError } from "@/server/shared";
import { copySharedTrip } from "@/server/trip-copy";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ shareId: shareIdSchema }).strict();

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** 把分享頁的旅程複製成自己的私人旅程。需登入，來源必須是本站。 */
export async function POST(request: NextRequest): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== appOrigin()) return json({ error: "forbidden" }, 403);
  const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session === null) return json({ error: "unauthorized" }, 401);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ error: "invalid_request" }, 400);
  try {
    return json({ tripId: await copySharedTrip(session.uid, body.data.shareId) });
  } catch (error) {
    if (error instanceof ToolInputError) return json({ error: "rejected", message: error.message }, 409);
    throw error;
  }
}
