import { tokenRequestSchema } from "@/schemas/oauth";
import { validateClientIdUrl } from "@/server/oauth/client";
import { OAuthError } from "@/server/oauth/errors";
import { jsonResponse, oauthErrorResponse } from "@/server/oauth/http";
import { exchangeAuthorizationCode, refreshTokens } from "@/server/oauth/store";

export const dynamic = "force-dynamic";

/** 授權碼換 token、refresh 輪替。請求內容為 application/x-www-form-urlencoded（RFC 6749）。 */
export async function POST(request: Request): Promise<Response> {
  try {
    if (!(request.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded")) {
      throw new OAuthError("invalid_request", "Content-Type 必須是 application/x-www-form-urlencoded");
    }
    const fields = Object.fromEntries(await request.formData());
    const grantType = fields.grant_type;
    if (grantType !== "authorization_code" && grantType !== "refresh_token") {
      throw new OAuthError("unsupported_grant_type", "只支援 authorization_code 與 refresh_token");
    }
    const parsed = tokenRequestSchema.safeParse(fields);
    if (!parsed.success) throw new OAuthError("invalid_request", "請求參數不完整或格式不正確");
    validateClientIdUrl(parsed.data.client_id);

    const tokens =
      parsed.data.grant_type === "authorization_code"
        ? await exchangeAuthorizationCode(parsed.data)
        : await refreshTokens(parsed.data);
    return jsonResponse(tokens);
  } catch (error) {
    if (error instanceof OAuthError) return oauthErrorResponse(error);
    console.error("oauth token failed", error);
    return oauthErrorResponse(new OAuthError("server_error", "伺服器發生錯誤", 500));
  }
}
