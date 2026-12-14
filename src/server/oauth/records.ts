import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { scopeSchema } from "@/schemas/oauth";

const timestamp = z.instanceof(Timestamp);

/** oauthRequests/{id}：已通過驗證、等待使用者同意的授權請求（TTL：expiresAt）。 */
export const requestDocSchema = z.object({
  uid: z.string().min(1),
  clientId: z.url(),
  clientHost: z.string().min(1),
  redirectUri: z.url(),
  codeChallenge: z.string().min(1),
  scopes: z.array(scopeSchema),
  resource: z.url(),
  state: z.string().nullable(),
  createdAt: timestamp,
  expiresAt: timestamp,
});
export type RequestDoc = z.infer<typeof requestDocSchema>;

/** oauthCodes/{sha256(code)}：授權碼，一次性（TTL：expiresAt）。 */
export const codeDocSchema = z.object({
  uid: z.string().min(1),
  clientId: z.url(),
  redirectUri: z.url(),
  codeChallenge: z.string().min(1),
  scopes: z.array(scopeSchema),
  resource: z.url(),
  usedAt: timestamp.nullable(),
  grantId: z.string().nullable(),
  expiresAt: timestamp,
});
export type CodeDoc = z.infer<typeof codeDocSchema>;

/** oauthGrants/{grantId}：一次授權（一個 Claude 連線）。TTL：refreshExpiresAt。 */
export const grantDocSchema = z.object({
  uid: z.string().min(1),
  clientId: z.url(),
  clientHost: z.string().min(1),
  scopes: z.array(scopeSchema),
  resource: z.url(),
  createdAt: timestamp,
  lastUsedAt: timestamp,
  revokedAt: timestamp.nullable(),
  accessHash: z.string().length(64),
  accessExpiresAt: timestamp,
  refreshHash: z.string().length(64),
  prevRefreshHash: z.string().length(64).nullable(),
  refreshExpiresAt: timestamp,
});
export type GrantDoc = z.infer<typeof grantDocSchema>;
