export type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_target"
  | "unsupported_grant_type"
  | "access_denied"
  | "server_error";

/** 依 RFC 6749 回給客戶端的錯誤。 */
export class OAuthError extends Error {
  constructor(
    readonly code: OAuthErrorCode,
    readonly description: string,
    readonly status: number = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}
