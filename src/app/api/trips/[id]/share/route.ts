import type { NextRequest } from "next/server";
import { z } from "zod";
import { appOrigin } from "@/lib/origin";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/session";
import { idSchema } from "@/schemas/mcp";
import { visibilitySchema } from "@/schemas/trip-input";
import { NO_STORE } from "@/server/oauth/http";
import { setSharing } from "@/server/shares";
import { ToolInputError } from "@/server/shared";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    visibility: visibilitySchema.optional(),
    showCosts: z.boolean().optional(),
    regenerate: z.boolean().optional(),
  })
  .strict();

interface RouteContext {
  params: Promise<{ id: string }>;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/** App 的分享設定：只有登入的本人能改自己的旅程；來源必須是本站。 */
export async function POST(request: NextRequest, context: RouteContext): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== appOrigin()) return json({ error: "forbidden" }, 403);
  const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session === null) return json({ error: "unauthorized" }, 401);
  const id = idSchema.safeParse((await context.params).id);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return json({ error: "invalid_request" }, 400);
  try {
    return json(await setSharing(session.uid, id.data, body.data, null));
  } catch (error) {
    if (error instanceof ToolInputError) return json({ error: "rejected", message: error.message }, 409);
    throw error;
  }
}
