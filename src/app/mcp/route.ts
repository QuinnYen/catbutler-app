import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { z } from "zod";
import { mcpResourceUrl } from "@/lib/origin";
import type { Scope } from "@/schemas/oauth";
import { authenticateRequest, insufficientScopeResponse, unauthorizedResponse } from "@/server/mcp/auth";
import { TOOL_SCOPES, buildMcpServer, isToolName } from "@/server/mcp/tools";
import { NO_STORE } from "@/server/oauth/http";
import type { AccessGrant } from "@/server/oauth/store";

export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 1_000_000;

const authExtraSchema = z.object({ uid: z.string().min(1), grantId: z.string().min(1), clientHost: z.string().min(1) });

/** 無狀態：每個請求建一個只屬於該使用者的 server，不保留 session。 */
const handler = createMcpHandler((ctx) => buildMcpServer(authExtraSchema.parse(ctx.authInfo?.extra)));

function toAuthInfo(grant: AccessGrant, token: string): AuthInfo {
  return {
    token,
    clientId: grant.clientId,
    scopes: grant.scopes,
    resource: new URL(mcpResourceUrl()),
    extra: { uid: grant.uid, grantId: grant.grantId, clientHost: new URL(grant.clientId).host },
  };
}

const rpcMessageSchema = z.object({
  method: z.string().optional(),
  params: z.object({ name: z.string().optional() }).optional(),
});

/** 這批 JSON-RPC 訊息裡，tools/call 需要但 token 沒有的 scope（必須在交給 SDK 之前判斷，才能回 403）。 */
function missingScopes(body: unknown, granted: readonly Scope[]): Scope[] | null {
  const messages = Array.isArray(body) ? body : [body];
  const required = new Set<Scope>();
  for (const message of messages) {
    const parsed = rpcMessageSchema.safeParse(message);
    if (!parsed.success || parsed.data.method !== "tools/call") continue;
    const name = parsed.data.params?.name;
    if (name !== undefined && isToolName(name)) required.add(TOOL_SCOPES[name]);
  }
  return [...required].some((scope) => !granted.includes(scope)) ? [...required] : null;
}

export async function POST(request: Request): Promise<Response> {
  const grant = await authenticateRequest(request);
  if (grant === null) return unauthorizedResponse(request.headers.has("authorization"));

  const text = await request.clone().text();
  let body: unknown;
  try {
    if (text.length > MAX_BODY_CHARS) throw new Error("too large");
    body = JSON.parse(text);
  } catch {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null },
      { status: 400, headers: NO_STORE },
    );
  }

  const missing = missingScopes(body, grant.scopes);
  if (missing !== null) return insufficientScopeResponse([...new Set([...grant.scopes, ...missing])]);

  const token = request.headers.get("authorization")?.slice("Bearer ".length) ?? "";
  const response = await handler.fetch(request, { authInfo: toAuthInfo(grant, token), parsedBody: body });
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(NO_STORE)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** 不提供 SSE 串流與 session 終止。先驗證身分，沒登入的 GET 也走 401 流程。 */
async function methodNotAllowed(request: Request): Promise<Response> {
  const grant = await authenticateRequest(request);
  if (grant === null) return unauthorizedResponse(request.headers.has("authorization"));
  return new Response(null, { status: 405, headers: { ...NO_STORE, allow: "POST" } });
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
