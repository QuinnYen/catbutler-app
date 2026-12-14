/**
 * 登入後要回去的位置（/login?next=）。只接受貓管家自己的 OAuth 授權請求，其餘一律視為沒有，
 * 避免被拿來當 open redirect。
 */
export function safeNext(raw: string | null): string | null {
  if (raw === null) return null;
  if (!raw.startsWith("/oauth/authorize?")) return null;
  // 擋掉 //、反斜線與控制字元（瀏覽器會把 /\ 當成 //）。
  if (/[\\\u0000-\u001f]/.test(raw)) return null;
  return raw;
}
