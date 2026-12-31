import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Scope } from "@/schemas/oauth";
import { guarded, type McpSession } from "@/server/mcp/session";
import { registerDailyTools } from "@/server/mcp/daily-tools";
import { registerTripTools } from "@/server/mcp/trip-tools";
import { registerTodoReadTools } from "@/server/mcp/todo-tools";
import { registerTodoWriteTools } from "@/server/mcp/todo-write-tools";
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
  create_todo: "write",
  update_todo: "write",
  set_todo_done: "write",
  trash_todo: "write",
  restore_todo: "write",
  create_category: "write",
  rename_category: "write",
  list_dailies: "read",
  get_daily: "read",
  create_daily: "write",
  update_daily: "write",
  set_daily_done: "write",
  trash_daily: "write",
  restore_daily: "write",
  list_trips: "read",
  get_trip: "read",
  create_trip: "write",
  edit_trip: "write",
  trash_trip: "write",
  restore_trip: "write",
  set_trip_sharing: "write",
} as const satisfies Record<string, Scope>;

export type ToolName = keyof typeof TOOL_SCOPES;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOL_SCOPES, name);
}

const whoamiOutput = z.object({ displayName: z.string().nullable() });

/** 為一個已驗證的使用者建立 MCP server；tool 都閉包在這個 uid，參數裡沒有 uid。 */
export function buildMcpServer(session: McpSession): McpServer {
  // 無狀態：不會主動推送「tool 清單變更」，所以不宣告 listChanged。
  // 預設會宣告，新版客戶端的 subscriptions/listen 就會得到一條不會結束的 SSE，吃滿 Cloud Run 逾時（300 秒）。
  const server = new McpServer({ name: "catbutler", version: "0.1.0" }, { capabilities: { tools: { listChanged: false } } });

  server.registerTool(
    "whoami",
    {
      description: "回傳目前授權給這個連接器的貓管家使用者名稱，用來確認連線正常。",
      outputSchema: whoamiOutput,
      annotations: { readOnlyHint: true },
    },
    guarded(session, "read", async () => {
      const displayName = await getDisplayName(session.uid);
      return {
        content: [{ type: "text", text: displayName === null ? "已連線（使用者未設定名稱）" : `已連線：${displayName}` }],
        structuredContent: { displayName },
      };
    }),
  );

  registerTodoReadTools(server, session);
  registerTodoWriteTools(server, session);
  registerDailyTools(server, session);
  registerTripTools(server, session);

  return server;
}
