import { z } from "zod";

/** 貓管家對外提供的 scope。 */
export const SCOPES = ["read", "write"] as const;
export const scopeSchema = z.enum(SCOPES);
export type Scope = z.infer<typeof scopeSchema>;

/** 授權伺服器 metadata 另外列出 offline_access，Claude 看到才會要 refresh token；實際上一律核發。 */
export const OFFLINE_ACCESS = "offline_access";

/** 空白分隔的 scope 字串，只留下我們支援的（offline_access 與未知項目忽略）；沒給時視為全部。 */
export function parseRequestedScopes(raw: string | undefined): Scope[] {
  if (raw === undefined || raw.trim() === "") return [...SCOPES];
  const requested = new Set(raw.split(/\s+/));
  const known = SCOPES.filter((scope) => requested.has(scope));
  return known;
}

/** PKCE（RFC 7636）：code_verifier 與 code_challenge 的格式。 */
export const codeVerifierSchema = z.string().regex(/^[A-Za-z0-9\-._~]{43,128}$/);
export const codeChallengeSchema = z.string().regex(/^[A-Za-z0-9\-_]{43}$/);

/** GET /oauth/authorize 的查詢參數。 */
export const authorizeQuerySchema = z.object({
  response_type: z.literal("code"),
  client_id: z.url(),
  redirect_uri: z.url(),
  code_challenge: codeChallengeSchema,
  code_challenge_method: z.literal("S256"),
  resource: z.url(),
  scope: z.string().max(200).optional(),
  state: z.string().max(512).optional(),
});

export type AuthorizeQuery = z.infer<typeof authorizeQuerySchema>;

/** POST /oauth/authorize（同意頁表單）。 */
export const consentFormSchema = z.object({
  request_id: z.string().min(1).max(128),
  decision: z.enum(["approve", "deny"]),
  scopes: z.array(z.string()),
});

export type ConsentForm = z.infer<typeof consentFormSchema>;

/** Client ID Metadata Document（draft-ietf-oauth-client-id-metadata-document）。 */
export const clientMetadataSchema = z.object({
  client_id: z.url(),
  client_name: z.string().max(200).optional(),
  redirect_uris: z.array(z.url()).min(1).max(10),
});

export type ClientMetadata = z.infer<typeof clientMetadataSchema>;

/** POST /oauth/token（application/x-www-form-urlencoded）。 */
export const tokenRequestSchema = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    code: z.string().min(1).max(256),
    code_verifier: codeVerifierSchema,
    client_id: z.url(),
    redirect_uri: z.url(),
    resource: z.url().optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: z.string().min(1).max(256),
    client_id: z.url(),
    resource: z.url().optional(),
  }),
]);

export type TokenRequest = z.infer<typeof tokenRequestSchema>;

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}
