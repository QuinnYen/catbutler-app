import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Scope } from "@/schemas/oauth";
import { registerTodoReadTools } from "@/server/mcp/todo-tools";
import { getDisplayName } from "@/server/users";

/**
 * 每個 tool 需要的 scope。HTTP 層的 scope 檢查（403 insufficient_scope）與註冊都用這一份，
 * 新增 tool 必須先加在這裡。
 */
export const TOOL_SCOPES = {
  whoami: "read",
  get_today: "read",
  list_todos: "read",
  search_todos: "read",
  get_todo: "read",
  list_categories: "read",
  list_trash: "read",
} as const satisfies Record<string, Scope>;

export type ToolName = keyof typeof TOOL_SCOPES;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOL_SCOPES, name);
}

const whoamiOutput = z.object({ displayName: z.string().nullable() });

/** 為一個已驗證的使用者建立 MCP server；tool 都閉包在這個 uid，參數裡沒有 uid。 */
export function buildMcpServer(uid: string): McpServer {
  const server = new McpServer({ name: "catbutler", version: "0.1.0" });

  server.registerTool(
    "whoami",
    {
      description: "回傳目前授權給這個連接器的貓管家使用者名稱，用來確認連線正常。",
      outputSchema: whoamiOutput,
      annotations: { readOnlyHint: true },
    },
    async () => {
      const displayName = await getDisplayName(uid);
      return {
        content: [{ type: "text", text: displayName === null ? "已連線（使用者未設定名稱）" : `已連線：${displayName}` }],
        structuredContent: { displayName },
      };
    },
  );

  registerTodoReadTools(server, uid);

  return server;
}
