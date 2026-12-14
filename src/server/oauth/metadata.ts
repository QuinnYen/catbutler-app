import { appOrigin, mcpResourceUrl } from "@/lib/origin";
import { OFFLINE_ACCESS, SCOPES } from "@/schemas/oauth";

/** RFC 9728 Protected Resource Metadata。 */
export function protectedResourceMetadata() {
  return {
    resource: mcpResourceUrl(),
    authorization_servers: [appOrigin()],
    scopes_supported: [...SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "CatButler 貓管家",
  };
}

/**
 * RFC 8414 Authorization Server Metadata。
 * Claude 要同時看到 client_id_metadata_document_supported 與 token_endpoint_auth_methods_supported 含 "none"，才會使用 CIMD。
 */
export function authorizationServerMetadata() {
  const origin = appOrigin();
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    revocation_endpoint_auth_methods_supported: ["none"],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [...SCOPES, OFFLINE_ACCESS],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}
