import { z } from "zod";

const originSchema = z
  .url()
  .refine((value) => new URL(value).origin === value, "APP_ORIGIN 必須是不含路徑與結尾斜線的網址，例如 https://example.com");

/** 這個應用的對外網址（OAuth issuer、MCP resource 的基礎）。每次呼叫都讀環境變數，避免建置時被烤進去。 */
export function appOrigin(): string {
  return originSchema.parse(process.env.APP_ORIGIN);
}

/** MCP 端點的網址，同時是 OAuth 的 resource（RFC 8707）。 */
export function mcpResourceUrl(): string {
  return `${appOrigin()}/mcp`;
}

/** Protected Resource Metadata 的網址（401 的 resource_metadata 指向這裡）。 */
export function protectedResourceMetadataUrl(): string {
  return `${appOrigin()}/.well-known/oauth-protected-resource/mcp`;
}
