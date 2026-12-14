import { OAuthError } from "@/server/oauth/errors";

/** OAuth 與 MCP 端點的回應一律不可被快取。 */
export const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" } as const;

export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

/** 依 RFC 6749 5.2 的錯誤格式。 */
export function oauthErrorResponse(error: OAuthError): Response {
  return jsonResponse({ error: error.code, error_description: error.description }, error.status);
}
