import { protectedResourceMetadataUrl } from "@/lib/origin";
import type { Scope } from "@/schemas/oauth";
import { NO_STORE } from "@/server/oauth/http";
import { authenticateAccessToken, type AccessGrant } from "@/server/oauth/store";

/** 取出 Authorization: Bearer 的 token。 */
export function bearerToken(request: Request): string | null {
  const match = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

/** 401：Claude 靠 resource_metadata 找到授權伺服器。帶了壞 token 時多一個 error="invalid_token"。 */
export function unauthorizedResponse(hadToken: boolean): Response {
  const parts = hadToken ? [`error="invalid_token"`] : [];
  parts.push(`resource_metadata="${protectedResourceMetadataUrl()}"`);
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: { ...NO_STORE, "content-type": "application/json", "www-authenticate": `Bearer ${parts.join(", ")}` },
  });
}

/** 403：權限不足，列出這次操作需要的全部 scope，讓 Claude 一次重新授權。 */
export function insufficientScopeResponse(required: readonly Scope[]): Response {
  return new Response(JSON.stringify({ error: "insufficient_scope" }), {
    status: 403,
    headers: {
      ...NO_STORE,
      "content-type": "application/json",
      "www-authenticate": `Bearer error="insufficient_scope", scope="${required.join(" ")}", resource_metadata="${protectedResourceMetadataUrl()}"`,
    },
  });
}

export async function authenticateRequest(request: Request): Promise<AccessGrant | null> {
  const token = bearerToken(request);
  return token === null ? null : authenticateAccessToken(token);
}
