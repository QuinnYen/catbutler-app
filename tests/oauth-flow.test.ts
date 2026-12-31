import { createHash } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminApp, verifySessionCookie } from "@/lib/session";
import { GET as authorizeGet, POST as authorizePost } from "@/app/oauth/authorize/route";
import { POST as tokenPost } from "@/app/oauth/token/route";
import { POST as revokePost } from "@/app/oauth/revoke/route";
import { DELETE as grantsDelete, GET as grantsGet } from "@/app/api/grants/route";
import { DELETE as mcpDelete, GET as mcpGet, POST as mcpPost } from "@/app/mcp/route";
import { GET as asMetadata } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as prMetadata } from "@/app/.well-known/oauth-protected-resource/mcp/route";

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  verifySessionCookie: vi.fn(),
}));

const ORIGIN = "https://catbutler.test";
const CLAUDE_CLIENT_ID = "https://claude.ai/oauth/client-metadata.json";
const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

const session = vi.mocked(verifySessionCookie);

function db() {
  return getFirestore(getAdminApp());
}

function signedInAs(uid: string | null): void {
  session.mockResolvedValue(uid === null ? null : { uid });
}

async function clearOauthData(): Promise<void> {
  for (const name of ["oauthRequests", "oauthCodes", "oauthGrants", "users"]) {
    const snap = await db().collection(name).get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
}

function authorizeUrl(overrides: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLAUDE_CLIENT_ID,
    redirect_uri: CLAUDE_REDIRECT,
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    resource: `${ORIGIN}/mcp`,
    scope: "read write offline_access",
    state: "xyz",
    ...overrides,
  });
  return `${ORIGIN}/oauth/authorize?${params.toString()}`;
}

interface TestRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: URLSearchParams;
}

function nextRequest(url: string, init: TestRequestInit = {}): NextRequest {
  return new NextRequest(url, { method: init.method, body: init.body, headers: { cookie: "__session=x", ...init.headers } });
}

async function startAuthorization(overrides: Record<string, string> = {}): Promise<string> {
  const response = await authorizeGet(nextRequest(authorizeUrl(overrides)));
  expect(response.status).toBe(200);
  const html = await response.text();
  const match = /name="request_id" value="([^"]+)"/.exec(html);
  if (match?.[1] === undefined) throw new Error(`沒有 request_id：${html}`);
  return match[1];
}

async function submitConsent(requestId: string, fields: Record<string, string | string[]>): Promise<Response> {
  const form = new URLSearchParams();
  form.set("request_id", requestId);
  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) form.append(key, item);
  }
  return authorizePost(
    nextRequest(`${ORIGIN}/oauth/authorize`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: ORIGIN },
      body: form,
    }),
  );
}

interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
  expires_in: number;
}

async function tokenRequest(fields: Record<string, string>): Promise<Response> {
  return tokenPost(
    new Request(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    }),
  );
}

async function obtainCode(scopes: string[] = ["read", "write"]): Promise<string> {
  const requestId = await startAuthorization();
  const response = await submitConsent(requestId, { decision: "approve", scopes });
  if (response.status !== 302) throw new Error(`同意失敗 ${response.status}：${await response.text()}`);
  const location = new URL(response.headers.get("location") ?? "");
  expect(location.origin + location.pathname).toBe(CLAUDE_REDIRECT);
  expect(location.searchParams.get("state")).toBe("xyz");
  expect(location.searchParams.get("iss")).toBe(ORIGIN);
  return location.searchParams.get("code") ?? "";
}

function codeExchange(code: string, overrides: Record<string, string> = {}): Promise<Response> {
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    code_verifier: VERIFIER,
    client_id: CLAUDE_CLIENT_ID,
    redirect_uri: CLAUDE_REDIRECT,
    resource: `${ORIGIN}/mcp`,
    ...overrides,
  });
}

async function getTokens(scopes?: string[]): Promise<Tokens> {
  const response = await codeExchange(await obtainCode(scopes));
  expect(response.status).toBe(200);
  return (await response.json()) as Tokens;
}

function refresh(refreshToken: string): Promise<Response> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: CLAUDE_CLIENT_ID });
}

function mcpCall(token: string | null, body: unknown): Promise<Response> {
  return mcpPost(
    new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    }),
  );
}

/** 回應可能是 JSON 或 SSE，兩種都取出第一個 JSON-RPC 訊息。 */
async function rpcResult(response: Response): Promise<{ result?: unknown; error?: unknown }> {
  const text = await response.text();
  const data = response.headers.get("content-type")?.includes("text/event-stream")
    ? (text.split("\n").find((line) => line.startsWith("data:"))?.slice(5) ?? "")
    : text;
  return JSON.parse(data) as { result?: unknown; error?: unknown };
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } },
};

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
  process.env.OAUTH_ALLOWED_CLIENT_HOSTS = "claude.ai";
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === CLAUDE_CLIENT_ID) {
      return Response.json({ client_id: CLAUDE_CLIENT_ID, client_name: "Claude", redirect_uris: [CLAUDE_REDIRECT] });
    }
    return realFetch(input, init);
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  await clearOauthData();
  await db().collection("users").doc("alice").set({ displayName: "Alice" });
  await db().collection("users").doc("bob").set({ displayName: "Bob" });
  signedInAs("alice");
});

describe("discovery", () => {
  it("Claude 選 CIMD 需要的欄位都在", async () => {
    const as = (await asMetadata().json()) as Record<string, unknown>;
    expect(as.issuer).toBe(ORIGIN);
    expect(as.client_id_metadata_document_supported).toBe(true);
    expect(as.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.registration_endpoint).toBeUndefined();
    expect(as.revocation_endpoint).toBe(`${ORIGIN}/oauth/revoke`);
    const pr = (await prMetadata().json()) as Record<string, unknown>;
    expect(pr.resource).toBe(`${ORIGIN}/mcp`);
    expect(pr.authorization_servers).toEqual([ORIGIN]);
  });
});

describe("/oauth/authorize", () => {
  it("沒登入導向 /login 並帶 next", async () => {
    signedInAs(null);
    const response = await authorizeGet(nextRequest(authorizeUrl()));
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toContain("/oauth/authorize?");
  });

  it.each([
    ["redirect_uri 不符", { redirect_uri: "https://evil.example/cb" }],
    ["resource 不符", { resource: "https://other.example/mcp" }],
    ["不在允許清單的 client", { client_id: "https://evil.example/client.json" }],
    ["缺少 PKCE", { code_challenge_method: "plain" }],
    ["不支援的 scope", { scope: "admin" }],
  ])("%s 顯示錯誤頁，不導向", async (_name, overrides) => {
    const response = await authorizeGet(nextRequest(authorizeUrl(overrides)));
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });

  it("同意頁的 Referrer-Policy 要讓同站表單帶出 Origin", async () => {
    const response = await authorizeGet(nextRequest(authorizeUrl()));
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
  });

  it("拒絕時帶 access_denied 回到客戶端", async () => {
    const requestId = await startAuthorization();
    const response = await submitConsent(requestId, { decision: "deny" });
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.searchParams.get("error")).toBe("access_denied");
    expect(location.searchParams.get("state")).toBe("xyz");
  });

  it("別人的授權請求不能被另一個帳號同意", async () => {
    const requestId = await startAuthorization();
    signedInAs("bob");
    const response = await submitConsent(requestId, { decision: "approve", scopes: ["read"] });
    expect(response.status).toBe(403);
    expect(response.headers.get("location")).toBeNull();
  });

  it("跨站來源的 POST 被拒絕", async () => {
    const requestId = await startAuthorization();
    const response = await authorizePost(
      nextRequest(`${ORIGIN}/oauth/authorize`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example" },
        body: new URLSearchParams({ request_id: requestId, decision: "approve", scopes: "read" }),
      }),
    );
    expect(response.status).toBe(403);
  });
});

describe("/oauth/token", () => {
  it("授權碼換 token，並只存雜湊", async () => {
    const tokens = await getTokens();
    expect(tokens.scope).toBe("read write");
    expect(tokens.expires_in).toBe(3600);
    const grants = await db().collection("oauthGrants").get();
    expect(grants.size).toBe(1);
    const stored = JSON.stringify(grants.docs[0]?.data());
    expect(stored).not.toContain(tokens.access_token);
    expect(stored).not.toContain(tokens.refresh_token);
  });

  it("只同意讀取時 token 只有 read", async () => {
    const tokens = await getTokens(["read"]);
    expect(tokens.scope).toBe("read");
  });

  it("授權碼只能用一次，重用會撤銷已發出的 token", async () => {
    const code = await obtainCode();
    const first = (await (await codeExchange(code)).json()) as Tokens;
    expect((await codeExchange(code)).status).toBe(400);
    const rejected = await mcpCall(first.access_token, INITIALIZE);
    expect(rejected.status).toBe(401);
  });

  it.each([
    ["錯誤的 verifier", { code_verifier: "A".repeat(43) }],
    ["錯誤的 redirect_uri", { redirect_uri: "https://claude.ai/other" }],
    ["錯誤的 resource", { resource: "https://other.example/mcp" }],
  ])("%s 失敗，且授權碼作廢", async (_name, overrides) => {
    const code = await obtainCode();
    const bad = await codeExchange(code, overrides);
    expect(bad.status).toBe(400);
    expect((await codeExchange(code)).status).toBe(400);
  });

  it("要求 form-urlencoded", async () => {
    const response = await tokenPost(
      new Request(`${ORIGIN}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant_type: "refresh_token" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe("invalid_request");
  });

  it("refresh 會輪替，舊的 refresh token 被重用時整個授權撤銷", async () => {
    const first = await getTokens();
    const rotatedResponse = await refresh(first.refresh_token);
    expect(rotatedResponse.status).toBe(200);
    const rotated = (await rotatedResponse.json()) as Tokens;
    expect(rotated.refresh_token).not.toBe(first.refresh_token);
    expect(rotated.access_token).not.toBe(first.access_token);

    expect((await mcpCall(first.access_token, INITIALIZE)).status).toBe(401);
    expect((await mcpCall(rotated.access_token, INITIALIZE)).status).toBe(200);

    const reuse = await refresh(first.refresh_token);
    expect(reuse.status).toBe(400);
    expect(((await reuse.json()) as { error: string }).error).toBe("invalid_grant");
    expect((await mcpCall(rotated.access_token, INITIALIZE)).status).toBe(401);
    expect((await refresh(rotated.refresh_token)).status).toBe(400);
  });

  it("refresh token 過期後失效", async () => {
    const tokens = await getTokens();
    const grants = await db().collection("oauthGrants").get();
    await grants.docs[0]?.ref.update({ refreshExpiresAt: new Date(Date.now() - 1000) });
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
  });
});

describe("/mcp", () => {
  it("沒有 token 回 401 並指向 resource metadata", async () => {
    const response = await mcpCall(null, INITIALIZE);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("壞 token 回 401 invalid_token", async () => {
    const response = await mcpCall("not-a-token", INITIALIZE);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  it("access token 過期回 401", async () => {
    const tokens = await getTokens();
    const grants = await db().collection("oauthGrants").get();
    await grants.docs[0]?.ref.update({ accessExpiresAt: new Date(Date.now() - 1000) });
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(401);
  });

  it("resource 不是這個端點的 grant 被拒絕（audience）", async () => {
    const tokens = await getTokens();
    const grants = await db().collection("oauthGrants").get();
    await grants.docs[0]?.ref.update({ resource: "https://other.example/mcp" });
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(401);
  });

  it("whoami 只回傳授權者自己的資訊", async () => {
    const tokens = await getTokens();
    const list = await rpcResult(await mcpCall(tokens.access_token, { jsonrpc: "2.0", id: 2, method: "tools/list" }));
    expect(JSON.stringify(list.result)).toContain("whoami");

    const call = await rpcResult(
      await mcpCall(tokens.access_token, {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "whoami", arguments: {} },
      }),
    );
    expect(JSON.stringify(call.result)).toContain("Alice");
    expect(JSON.stringify(call.result)).not.toContain("Bob");

    signedInAs("bob");
    const bobTokens = await getTokens();
    const bobCall = await rpcResult(
      await mcpCall(bobTokens.access_token, {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "whoami", arguments: {} },
      }),
    );
    expect(JSON.stringify(bobCall.result)).toContain("Bob");
  });

  it("GET 與 DELETE：沒 token 回 401，有 token 回 405", async () => {
    const anonymous = await mcpGet(new Request(`${ORIGIN}/mcp`));
    expect(anonymous.status).toBe(401);
    const tokens = await getTokens();
    const headers = { authorization: `Bearer ${tokens.access_token}` };
    expect((await mcpGet(new Request(`${ORIGIN}/mcp`, { headers }))).status).toBe(405);
    expect((await mcpDelete(new Request(`${ORIGIN}/mcp`, { method: "DELETE", headers }))).status).toBe(405);
  });

  it("不是 JSON 的內容回 400", async () => {
    const tokens = await getTokens();
    const response = await mcpPost(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
  });
});

function revoke(fields: Record<string, string>): Promise<Response> {
  return revokePost(
    new Request(`${ORIGIN}/oauth/revoke`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    }),
  );
}

describe("/oauth/revoke", () => {
  it("用 refresh token 撤銷後，access 與 refresh 都立即失效", async () => {
    const tokens = await getTokens();
    expect((await revoke({ token: tokens.refresh_token, client_id: CLAUDE_CLIENT_ID })).status).toBe(200);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(401);
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
  });

  it("用 access token 也能撤銷", async () => {
    const tokens = await getTokens();
    expect((await revoke({ token: tokens.access_token, client_id: CLAUDE_CLIENT_ID })).status).toBe(200);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(401);
  });

  it("client_id 不符或 token 不存在都回 200，但授權不受影響", async () => {
    const tokens = await getTokens();
    expect((await revoke({ token: tokens.access_token, client_id: "https://claude.ai/other.json" })).status).toBe(200);
    expect((await revoke({ token: "no-such-token", client_id: CLAUDE_CLIENT_ID })).status).toBe(200);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(200);
  });

  it("缺 token 回 400", async () => {
    expect((await revoke({ client_id: CLAUDE_CLIENT_ID })).status).toBe(400);
  });
});

function grantsRequest(method: "GET" | "DELETE", body?: unknown, origin: string = ORIGIN): NextRequest {
  return new NextRequest(`${ORIGIN}/api/grants`, {
    method,
    headers: { cookie: "__session=x", origin, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("/api/grants（設定頁）", () => {
  it("只列出自己有效的授權，且不含任何 token 資料", async () => {
    await getTokens();
    const listed = (await (await grantsGet(grantsRequest("GET"))).json()) as { grants: Array<Record<string, unknown>> };
    expect(listed.grants).toHaveLength(1);
    expect(listed.grants[0]).toMatchObject({ clientHost: "claude.ai", scopes: ["read", "write"] });
    expect(Object.keys(listed.grants[0] ?? {}).sort()).toEqual(["clientHost", "createdAt", "id", "lastUsedAt", "scopes"]);

    signedInAs("bob");
    expect(((await (await grantsGet(grantsRequest("GET"))).json()) as { grants: unknown[] }).grants).toEqual([]);
  });

  it("同一個應用重新授權會取代舊授權，列表只剩一筆", async () => {
    const first = await getTokens();
    const second = await getTokens();
    expect(((await (await grantsGet(grantsRequest("GET"))).json()) as { grants: unknown[] }).grants).toHaveLength(1);
    expect((await mcpCall(first.access_token, INITIALIZE)).status).toBe(401);
    expect((await refresh(first.refresh_token)).status).toBe(400);
    expect((await mcpCall(second.access_token, INITIALIZE)).status).toBe(200);
  });

  it("撤銷自己的授權後 token 立即失效、列表消失", async () => {
    const tokens = await getTokens();
    const id = ((await (await grantsGet(grantsRequest("GET"))).json()) as { grants: Array<{ id: string }> }).grants[0]?.id ?? "";
    expect((await grantsDelete(grantsRequest("DELETE", { id }))).status).toBe(200);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(401);
    expect((await refresh(tokens.refresh_token)).status).toBe(400);
    expect(((await (await grantsGet(grantsRequest("GET"))).json()) as { grants: unknown[] }).grants).toEqual([]);
    expect((await grantsDelete(grantsRequest("DELETE", { id }))).status).toBe(200);
  });

  it("不能撤銷別人的授權", async () => {
    const tokens = await getTokens();
    const id = ((await (await grantsGet(grantsRequest("GET"))).json()) as { grants: Array<{ id: string }> }).grants[0]?.id ?? "";
    signedInAs("bob");
    expect((await grantsDelete(grantsRequest("DELETE", { id }))).status).toBe(404);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(200);
  });

  it("沒登入回 401；跨站來源的撤銷被拒絕", async () => {
    const tokens = await getTokens();
    signedInAs(null);
    expect((await grantsGet(grantsRequest("GET"))).status).toBe(401);
    signedInAs("alice");
    expect((await grantsDelete(grantsRequest("DELETE", { id: "x" }, "https://evil.example"))).status).toBe(403);
    expect((await mcpCall(tokens.access_token, INITIALIZE)).status).toBe(200);
  });
});
