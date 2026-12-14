import { z } from "zod";
import { validateClientIdUrl } from "@/server/oauth/client";
import { OAuthError } from "@/server/oauth/errors";
import { jsonResponse, oauthErrorResponse } from "@/server/oauth/http";
import { revokeByToken } from "@/server/oauth/store";

export const dynamic = "force-dynamic";

const revokeRequestSchema = z.object({
  token: z.string().min(1).max(512),
  client_id: z.string().min(1),
});

/** RFC 7009 token revocation：public client 以 token 與 client_id 撤銷授權。成功與「查無此 token」都回 200。 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!(request.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded")) {
      throw new OAuthError("invalid_request", "Content-Type 必須是 application/x-www-form-urlencoded");
    }
    const parsed = revokeRequestSchema.safeParse(Object.fromEntries(await request.formData()));
    if (!parsed.success) throw new OAuthError("invalid_request", "請求參數不完整或格式不正確");
    validateClientIdUrl(parsed.data.client_id);
    await revokeByToken(parsed.data.token, parsed.data.client_id);
    return jsonResponse({});
  } catch (error) {
    if (error instanceof OAuthError) return oauthErrorResponse(error);
    console.error("oauth revoke failed", error);
    return oauthErrorResponse(new OAuthError("server_error", "伺服器發生錯誤", 500));
  }
}
