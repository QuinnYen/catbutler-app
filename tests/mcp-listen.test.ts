import { beforeAll, describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/mcp/route";
import { ORIGIN, accessTokenFor } from "./mcp-helpers";

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
  process.env.OAUTH_ALLOWED_CLIENT_HOSTS = "claude.ai";
});

describe("MCP 請求必須回完就結束", () => {
  it("subscriptions/listen 立即完成，不會變成長連線 SSE", async () => {
    const token = await accessTokenFor("alice");
    const body = {
      jsonrpc: "2.0",
      id: 1,
      method: "subscriptions/listen",
      params: {
        notifications: { toolsListChanged: true },
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    };
    const response = await mcpPost(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
          "mcp-protocol-version": "2026-07-28",
          "mcp-method": "subscriptions/listen",
        },
        body: JSON.stringify(body),
      }),
    );
    // 若串流不結束，text() 會一直等到測試逾時而失敗。
    const text = await response.text();
    expect(text).toContain('"resultType":"complete"');
  });
});
