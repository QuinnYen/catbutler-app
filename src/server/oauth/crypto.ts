import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 256 位元隨機字串（base64url）；token、授權碼、request id 都用它。 */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** PKCE S256：base64url(sha256(verifier)) 必須等於 challenge。 */
export function verifyPkce(verifier: string, challenge: string): boolean {
  const expected = createHash("sha256").update(verifier).digest("base64url");
  const a = Buffer.from(expected);
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}
