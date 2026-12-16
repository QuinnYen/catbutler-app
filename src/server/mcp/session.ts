import { takeRateToken } from "@/server/mcp/rate-limit";
import type { Scope } from "@/schemas/oauth";
import { ToolInputError } from "@/server/shared";

/** 一個已驗證的 MCP 連線：uid 與授權紀錄都來自 access token，不是 tool 參數。 */
export interface McpSession {
  uid: string;
  grantId: string;
  clientHost: string;
}

/** 成功的 tool 結果：同時給文字與結構化內容。 */
export function ok<T extends Record<string, unknown>>(structured: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(structured) }], structuredContent: structured };
}

export function toolError(message: string) {
  return { isError: true as const, content: [{ type: "text" as const, text: message }] };
}

/**
 * 每個 tool 都經過這一層：先檢查速率限制，再執行；可預期的輸入錯誤（找不到、驗證失敗）轉成 isError 結果，
 * 讓 Claude 讀得到原因並自行修正。其他錯誤照常往外拋。
 */
export function guarded<A extends unknown[], R>(
  session: McpSession,
  scope: Scope,
  handler: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | ReturnType<typeof toolError>> {
  return async (...args: A) => {
    const decision = takeRateToken(session.grantId, scope);
    if (!decision.allowed) return toolError(`操作太頻繁，請約 ${decision.retryAfterSeconds} 秒後再試。`);
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof ToolInputError) return toolError(error.message);
      throw error;
    }
  };
}
