import { z } from "zod";
import { clientMetadataSchema, type ClientMetadata } from "@/schemas/oauth";
import { OAuthError } from "@/server/oauth/errors";

const FETCH_TIMEOUT_MS = 5000;
const MAX_METADATA_BYTES = 64 * 1024;

const allowedHostsSchema = z
  .string()
  .min(1)
  .transform((value) => value.split(",").map((host) => host.trim().toLowerCase()).filter((host) => host !== ""));

/** 允許使用 CIMD 的 client_id 主機（環境變數 OAUTH_ALLOWED_CLIENT_HOSTS，逗號分隔）。 */
export function allowedClientHosts(): string[] {
  return allowedHostsSchema.parse(process.env.OAUTH_ALLOWED_CLIENT_HOSTS);
}

/** client_id 必須是 https、含路徑、沒有帳密與埠、沒有 fragment，且主機在允許清單。回傳主機名稱。 */
export function validateClientIdUrl(clientId: string): string {
  const url = new URL(clientId);
  if (
    url.protocol !== "https:" ||
    url.pathname === "/" ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== "" ||
    url.hash !== ""
  ) {
    throw new OAuthError("invalid_client", "client_id 必須是 https 網址，且含路徑");
  }
  const host = url.hostname.toLowerCase();
  if (!allowedClientHosts().includes(host)) {
    throw new OAuthError("invalid_client", `不接受來自 ${host} 的應用程式`);
  }
  return host;
}

/** 以限制過的方式抓 Client ID Metadata Document：5 秒、64 KB、不跟隨轉址。 */
export async function fetchClientMetadata(clientId: string): Promise<ClientMetadata> {
  validateClientIdUrl(clientId);
  let response: Response;
  try {
    response = await fetch(clientId, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
  } catch {
    throw new OAuthError("invalid_client", "無法取得應用程式的 client metadata");
  }
  if (response.status !== 200 || response.body === null) {
    throw new OAuthError("invalid_client", "無法取得應用程式的 client metadata");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_METADATA_BYTES) {
      await reader.cancel();
      throw new OAuthError("invalid_client", "client metadata 太大");
    }
    chunks.push(value);
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new OAuthError("invalid_client", "client metadata 不是有效的 JSON");
  }
  const parsed = clientMetadataSchema.safeParse(json);
  if (!parsed.success || parsed.data.client_id !== clientId) {
    throw new OAuthError("invalid_client", "client metadata 的內容不正確");
  }
  return parsed.data;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** redirect_uri 必須是 https 或 loopback 的 http。 */
function isAcceptableRedirect(url: URL): boolean {
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname));
}

/**
 * redirect_uri 必須與 metadata 登記的其中一個完全相同；
 * loopback（localhost、127.0.0.1、::1）依 RFC 8252 忽略埠。
 */
export function redirectUriMatches(requested: string, registered: readonly string[]): boolean {
  const target = new URL(requested);
  if (!isAcceptableRedirect(target) || target.hash !== "") return false;
  return registered.some((candidate) => {
    const url = new URL(candidate);
    if (!isAcceptableRedirect(url)) return false;
    if (url.protocol === "http:") {
      return (
        target.protocol === "http:" &&
        target.hostname === url.hostname &&
        target.pathname === url.pathname &&
        target.search === url.search
      );
    }
    return target.href === url.href;
  });
}
