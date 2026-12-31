import { Timestamp, type CollectionReference, type Firestore } from "firebase-admin/firestore";
import { mcpResourceUrl } from "@/lib/origin";
import { type Scope, type TokenRequest, type TokenResponse } from "@/schemas/oauth";
import { getAdminDb } from "@/server/firestore";
import { randomToken, sha256Hex, verifyPkce } from "@/server/oauth/crypto";
import { OAuthError } from "@/server/oauth/errors";
import {
  codeDocSchema,
  grantDocSchema,
  requestDocSchema,
  type GrantDoc,
  type RequestDoc,
} from "@/server/oauth/records";

export const REQUEST_TTL_MS = 10 * 60 * 1000;
export const CODE_TTL_MS = 60 * 1000;
export const ACCESS_TTL_MS = 60 * 60 * 1000;
/** refresh token 從最後一次使用起算，這麼久沒用就失效。 */
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** lastUsedAt 最多每隔這麼久更新一次，避免每個 MCP 請求都寫入。 */
const LAST_USED_GRANULARITY_MS = 60 * 1000;

function requests(db: Firestore): CollectionReference {
  return db.collection("oauthRequests");
}
function codes(db: Firestore): CollectionReference {
  return db.collection("oauthCodes");
}
function grants(db: Firestore): CollectionReference {
  return db.collection("oauthGrants");
}

export interface NewRequest {
  uid: string;
  clientId: string;
  clientHost: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: Scope[];
  resource: string;
  state: string | null;
}

/** 儲存已驗證的授權請求，回傳 request id。 */
export async function createRequest(input: NewRequest, now: Date = new Date()): Promise<string> {
  const id = randomToken();
  await requests(getAdminDb())
    .doc(id)
    .set({ ...input, createdAt: now, expiresAt: new Date(now.getTime() + REQUEST_TTL_MS) });
  return id;
}

/** 讀取授權請求；不存在或過期回傳 null。 */
export async function getRequest(id: string, now: Date = new Date()): Promise<RequestDoc | null> {
  const snap = await requests(getAdminDb()).doc(id).get();
  if (!snap.exists) return null;
  const doc = requestDocSchema.parse(snap.data());
  return doc.expiresAt.toMillis() <= now.getTime() ? null : doc;
}

export async function deleteRequest(id: string): Promise<void> {
  await requests(getAdminDb()).doc(id).delete();
}

export interface ApprovedAuthorization {
  code: string;
  redirectUri: string;
  state: string | null;
}

/** 使用者同意：刪除請求並核發授權碼（只存雜湊）。request 必須屬於這個 uid。 */
export async function approveRequest(
  id: string,
  uid: string,
  grantedScopes: Scope[],
  now: Date = new Date(),
): Promise<ApprovedAuthorization> {
  const db = getAdminDb();
  const code = randomToken();
  const approved = await db.runTransaction(async (tx) => {
    const ref = requests(db).doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const request = requestDocSchema.parse(snap.data());
    if (request.uid !== uid || request.expiresAt.toMillis() <= now.getTime()) return null;
    tx.delete(ref);
    tx.set(codes(db).doc(sha256Hex(code)), {
      uid,
      clientId: request.clientId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      scopes: grantedScopes,
      resource: request.resource,
      usedAt: null,
      grantId: null,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    });
    return request;
  });
  if (approved === null) throw new OAuthError("invalid_request", "授權請求不存在或已過期");
  return { code, redirectUri: approved.redirectUri, state: approved.state };
}

function tokenResponse(access: string, refresh: string, scopes: Scope[]): TokenResponse {
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_MS / 1000,
    refresh_token: refresh,
    scope: scopes.join(" "),
  };
}

type ExchangeOutcome =
  | { kind: "ok"; scopes: Scope[] }
  | { kind: "fail"; error: OAuthError };

/**
 * 以授權碼換 token。授權碼只能用一次：重複使用視為被盜用，連帶撤銷它換出的 grant；
 * 驗證失敗（PKCE、client、redirect 不符）也會讓授權碼作廢。
 */
export async function exchangeAuthorizationCode(
  request: Extract<TokenRequest, { grant_type: "authorization_code" }>,
  now: Date = new Date(),
): Promise<TokenResponse> {
  const db = getAdminDb();
  const access = randomToken();
  const refresh = randomToken();
  const codeRef = codes(db).doc(sha256Hex(request.code));

  const outcome = await db.runTransaction(async (tx): Promise<ExchangeOutcome> => {
    const snap = await tx.get(codeRef);
    const invalid = (description: string): ExchangeOutcome => ({
      kind: "fail",
      error: new OAuthError("invalid_grant", description),
    });
    if (!snap.exists) return invalid("授權碼無效");
    const code = codeDocSchema.parse(snap.data());
    // 同一個 client 重新授權會取代舊授權；先讀完再寫（交易規定）。
    const sameClient = await tx.get(grants(db).where("uid", "==", code.uid).where("clientId", "==", code.clientId));
    if (code.usedAt !== null) {
      if (code.grantId !== null) tx.update(grants(db).doc(code.grantId), { revokedAt: now });
      return invalid("授權碼已使用");
    }
    tx.update(codeRef, { usedAt: now });
    if (code.expiresAt.toMillis() <= now.getTime()) return invalid("授權碼已過期");
    if (code.clientId !== request.client_id || code.redirectUri !== request.redirect_uri) {
      return invalid("授權碼與 client 或 redirect_uri 不符");
    }
    if (!verifyPkce(request.code_verifier, code.codeChallenge)) return invalid("PKCE 驗證失敗");
    if (request.resource !== undefined && request.resource !== code.resource) {
      return { kind: "fail", error: new OAuthError("invalid_target", "resource 與授權時不符") };
    }
    for (const old of sameClient.docs) {
      if (grantDocSchema.parse(old.data()).revokedAt === null) tx.update(old.ref, { revokedAt: Timestamp.fromDate(now) });
    }
    const grantRef = grants(db).doc();
    const grant: GrantDoc = buildGrant(code, access, refresh, now);
    tx.set(grantRef, grant);
    tx.update(codeRef, { usedAt: now, grantId: grantRef.id });
    return { kind: "ok", scopes: code.scopes };
  });

  if (outcome.kind === "fail") throw outcome.error;
  return tokenResponse(access, refresh, outcome.scopes);
}

function buildGrant(
  code: { uid: string; clientId: string; scopes: Scope[]; resource: string },
  access: string,
  refresh: string,
  now: Date,
): GrantDoc {
  return {
    uid: code.uid,
    clientId: code.clientId,
    clientHost: new URL(code.clientId).hostname,
    scopes: code.scopes,
    resource: code.resource,
    createdAt: Timestamp.fromDate(now),
    lastUsedAt: Timestamp.fromDate(now),
    revokedAt: null,
    accessHash: sha256Hex(access),
    accessExpiresAt: Timestamp.fromDate(new Date(now.getTime() + ACCESS_TTL_MS)),
    refreshHash: sha256Hex(refresh),
    prevRefreshHash: null,
    refreshExpiresAt: Timestamp.fromDate(new Date(now.getTime() + REFRESH_TTL_MS)),
  };
}

/** 通過驗證的 access token 所代表的授權。 */
export interface AccessGrant {
  grantId: string;
  uid: string;
  clientId: string;
  scopes: Scope[];
  resource: string;
}

/**
 * 驗證 access token：以雜湊查 grant，檢查未撤銷、未過期，且是發給這個 MCP 端點的（audience）。
 * 任何一項不符回傳 null。
 */
export async function authenticateAccessToken(token: string, now: Date = new Date()): Promise<AccessGrant | null> {
  const db = getAdminDb();
  const found = await grants(db).where("accessHash", "==", sha256Hex(token)).limit(1).get();
  const doc = found.docs[0];
  if (doc === undefined) return null;
  const grant = grantDocSchema.parse(doc.data());
  if (
    grant.revokedAt !== null ||
    grant.accessExpiresAt.toMillis() <= now.getTime() ||
    grant.resource !== mcpResourceUrl()
  ) {
    return null;
  }
  if (now.getTime() - grant.lastUsedAt.toMillis() > LAST_USED_GRANULARITY_MS) {
    await doc.ref.update({ lastUsedAt: Timestamp.fromDate(now) });
  }
  return { grantId: doc.id, uid: grant.uid, clientId: grant.clientId, scopes: grant.scopes, resource: grant.resource };
}

type RefreshOutcome =
  | { kind: "ok"; scopes: Scope[] }
  | { kind: "fail"; error: OAuthError };

/**
 * 以 refresh token 換新 token，同時輪替 refresh token。
 * 舊的 refresh token 再被使用（重用）視為被盜用，整個 grant 撤銷。
 */
export async function refreshTokens(
  request: Extract<TokenRequest, { grant_type: "refresh_token" }>,
  now: Date = new Date(),
): Promise<TokenResponse> {
  const db = getAdminDb();
  const presentedHash = sha256Hex(request.refresh_token);
  const access = randomToken();
  const refresh = randomToken();

  const outcome = await db.runTransaction(async (tx): Promise<RefreshOutcome> => {
    const invalid = (description: string): RefreshOutcome => ({
      kind: "fail",
      error: new OAuthError("invalid_grant", description),
    });
    const current = await tx.get(grants(db).where("refreshHash", "==", presentedHash).limit(1));
    const doc = current.docs[0];
    if (doc === undefined) {
      const previous = await tx.get(grants(db).where("prevRefreshHash", "==", presentedHash).limit(1));
      const reused = previous.docs[0];
      if (reused !== undefined) tx.update(reused.ref, { revokedAt: Timestamp.fromDate(now) });
      return invalid("refresh token 無效");
    }
    const grant = grantDocSchema.parse(doc.data());
    if (
      grant.revokedAt !== null ||
      grant.refreshExpiresAt.toMillis() <= now.getTime() ||
      grant.clientId !== request.client_id
    ) {
      return invalid("refresh token 無效");
    }
    if (request.resource !== undefined && request.resource !== grant.resource) {
      return { kind: "fail", error: new OAuthError("invalid_target", "resource 與授權時不符") };
    }
    tx.update(doc.ref, {
      accessHash: sha256Hex(access),
      accessExpiresAt: Timestamp.fromDate(new Date(now.getTime() + ACCESS_TTL_MS)),
      refreshHash: sha256Hex(refresh),
      prevRefreshHash: presentedHash,
      refreshExpiresAt: Timestamp.fromDate(new Date(now.getTime() + REFRESH_TTL_MS)),
      lastUsedAt: Timestamp.fromDate(now),
    });
    return { kind: "ok", scopes: grant.scopes };
  });

  if (outcome.kind === "fail") throw outcome.error;
  return tokenResponse(access, refresh, outcome.scopes);
}

/** 設定頁顯示用的授權摘要，不含任何 token 雜湊。 */
export interface GrantSummary {
  id: string;
  clientHost: string;
  scopes: Scope[];
  createdAt: string;
  lastUsedAt: string;
}

/** 這個使用者目前有效的授權（未撤銷、refresh token 未過期），最近使用的在前。 */
export async function listGrants(uid: string, now: Date = new Date()): Promise<GrantSummary[]> {
  const snap = await grants(getAdminDb()).where("uid", "==", uid).get();
  return snap.docs
    .map((doc) => ({ id: doc.id, grant: grantDocSchema.parse(doc.data()) }))
    .filter(({ grant }) => grant.revokedAt === null && grant.refreshExpiresAt.toMillis() > now.getTime())
    .sort((a, b) => b.grant.lastUsedAt.toMillis() - a.grant.lastUsedAt.toMillis())
    .map(({ id, grant }) => ({
      id,
      clientHost: grant.clientHost,
      scopes: grant.scopes,
      createdAt: grant.createdAt.toDate().toISOString(),
      lastUsedAt: grant.lastUsedAt.toDate().toISOString(),
    }));
}

/** 使用者撤銷自己的授權：access 與 refresh token 立即失效。不是自己的或不存在回傳 false。已撤銷的視為成功。 */
export async function revokeGrant(uid: string, grantId: string, now: Date = new Date()): Promise<boolean> {
  const ref = grants(getAdminDb()).doc(grantId);
  return getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const grant = grantDocSchema.parse(snap.data());
    if (grant.uid !== uid) return false;
    if (grant.revokedAt === null) tx.update(ref, { revokedAt: Timestamp.fromDate(now) });
    return true;
  });
}

/**
 * RFC 7009：client 以 access 或 refresh token 撤銷整個授權。client_id 必須與授權相符；
 * token 不存在或不符一律當作成功（不洩漏 token 是否有效）。
 */
export async function revokeByToken(token: string, clientId: string, now: Date = new Date()): Promise<void> {
  const db = getAdminDb();
  const hash = sha256Hex(token);
  for (const field of ["accessHash", "refreshHash"] as const) {
    const found = await grants(db).where(field, "==", hash).limit(1).get();
    const doc = found.docs[0];
    if (doc === undefined) continue;
    const grant = grantDocSchema.parse(doc.data());
    if (grant.clientId === clientId && grant.revokedAt === null) await doc.ref.update({ revokedAt: Timestamp.fromDate(now) });
    return;
  }
}
