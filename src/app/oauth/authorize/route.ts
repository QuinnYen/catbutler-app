import type { NextRequest } from "next/server";
import { appOrigin, mcpResourceUrl } from "@/lib/origin";
import { SESSION_COOKIE_NAME, verifySessionCookie } from "@/lib/session";
import {
  authorizeQuerySchema,
  consentFormSchema,
  parseRequestedScopes,
  type Scope,
} from "@/schemas/oauth";
import { fetchClientMetadata, redirectUriMatches, validateClientIdUrl } from "@/server/oauth/client";
import { OAuthError } from "@/server/oauth/errors";
import { consentPage, errorPage } from "@/server/oauth/html";
import { approveRequest, createRequest, deleteRequest, getRequest } from "@/server/oauth/store";
import { getDisplayName } from "@/server/users";

export const dynamic = "force-dynamic";

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });
}

/** 回到客戶端的 redirect_uri，帶上 iss（RFC 9207）。 */
function redirectToClient(redirectUri: string, params: Record<string, string | null>): Response {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null) url.searchParams.set(key, value);
  }
  url.searchParams.set("iss", appOrigin());
  return redirect(url.toString());
}

/** 授權請求被拒時留下原因（不含任何 token），方便在 Cloud Logging 排查連線失敗。 */
function reject(message: string, detail: Record<string, unknown>, status = 400): Response {
  console.warn("oauth authorize rejected", { message, ...detail });
  return errorPage(message, status);
}

/** 驗證授權請求並顯示同意頁；沒登入先去 /login。驗證不過一律顯示錯誤頁，不導向 redirect_uri。 */
export async function GET(request: NextRequest): Promise<Response> {
  const parsed = authorizeQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) {
    return reject("授權請求的參數不完整或格式不正確", {
      invalid: parsed.error.issues.map((issue) => issue.path.join(".")),
      clientId: request.nextUrl.searchParams.get("client_id"),
    });
  }
  const query = parsed.data;

  try {
    const clientHost = validateClientIdUrl(query.client_id);
    const metadata = await fetchClientMetadata(query.client_id);
    if (!redirectUriMatches(query.redirect_uri, metadata.redirect_uris)) {
      return reject("redirect_uri 與應用程式登記的不符", {
        clientId: query.client_id,
        redirectUri: query.redirect_uri,
        registered: metadata.redirect_uris,
      });
    }
    if (query.resource !== mcpResourceUrl()) {
      return reject("resource 不是這個服務的 MCP 端點", { resource: query.resource, expected: mcpResourceUrl() });
    }
    const scopes = parseRequestedScopes(query.scope);
    if (scopes.length === 0) return reject("要求的權限不支援", { scope: query.scope });

    const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
    if (session === null) {
      const next = request.nextUrl.pathname + request.nextUrl.search;
      return redirect(`${appOrigin()}/login?next=${encodeURIComponent(next)}`);
    }

    const requestId = await createRequest({
      uid: session.uid,
      clientId: query.client_id,
      clientHost,
      redirectUri: query.redirect_uri,
      codeChallenge: query.code_challenge,
      scopes,
      resource: query.resource,
      state: query.state ?? null,
    });
    return consentPage({
      requestId,
      clientHost,
      redirectHost: new URL(query.redirect_uri).host,
      displayName: await getDisplayName(session.uid),
      scopes,
    });
  } catch (error) {
    if (error instanceof OAuthError) {
      return reject(error.description, { clientId: query.client_id, redirectUri: query.redirect_uri }, error.status);
    }
    console.error("oauth authorize failed", error);
    return errorPage("伺服器發生錯誤，請稍後再試", 500);
  }
}

/** 同意頁送出：核發授權碼或回報拒絕。 */
export async function POST(request: NextRequest): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== appOrigin()) return errorPage("請求來源不正確", 403);

  const session = await verifySessionCookie(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (session === null) return errorPage("登入已過期，請重新連線", 401);

  const form = await request.formData();
  const parsed = consentFormSchema.safeParse({
    request_id: form.get("request_id"),
    decision: form.get("decision"),
    scopes: form.getAll("scopes").filter((value): value is string => typeof value === "string"),
  });
  if (!parsed.success) return errorPage("表單內容不正確");

  try {
    const pending = await getRequest(parsed.data.request_id);
    if (pending === null) return errorPage("授權請求已過期，請重新連線");
    if (pending.uid !== session.uid) return errorPage("這個授權請求不屬於目前登入的帳號", 403);

    if (parsed.data.decision === "deny") {
      await deleteRequest(parsed.data.request_id);
      return redirectToClient(pending.redirectUri, { error: "access_denied", state: pending.state });
    }

    const chosen = new Set(parsed.data.scopes);
    const granted: Scope[] = pending.scopes.filter(
      (scope) => scope === "read" || chosen.has(scope),
    );
    const approved = await approveRequest(parsed.data.request_id, session.uid, granted);
    return redirectToClient(approved.redirectUri, { code: approved.code, state: approved.state });
  } catch (error) {
    if (error instanceof OAuthError) return errorPage(error.description, error.status);
    console.error("oauth consent failed", error);
    return errorPage("伺服器發生錯誤，請稍後再試", 500);
  }
}
