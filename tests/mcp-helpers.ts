import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { POST as mcpPost } from "@/app/mcp/route";
import { getAdminApp } from "@/lib/session";
import { sha256Hex } from "@/server/oauth/crypto";

export const ORIGIN = "https://catbutler.test";

export function db() {
  return getFirestore(getAdminApp());
}

export interface SeedTodo {
  title: string;
  note?: string;
  location?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  listId?: string | null;
  done?: boolean;
  purgeAt?: Date | null;
  important?: boolean;
  createdAt?: Date;
}

export async function seedTodo(uid: string, id: string, todo: SeedTodo): Promise<void> {
  const created = Timestamp.fromDate(todo.createdAt ?? new Date("2026-12-01T00:00:00Z"));
  await db()
    .collection("users")
    .doc(uid)
    .collection("todos")
    .doc(id)
    .set({
      title: todo.title,
      note: todo.note ?? "",
      dueDate: todo.dueDate ?? null,
      dueTime: todo.dueTime ?? null,
      location: todo.location ?? "",
      repeat: null,
      reminders: [],
      listId: todo.listId ?? null,
      important: todo.important ?? false,
      order: "",
      purgeAt: todo.purgeAt === undefined || todo.purgeAt === null ? null : Timestamp.fromDate(todo.purgeAt),
      done: todo.done ?? false,
      doneAt: todo.done ? created : null,
      createdAt: created,
      updatedAt: created,
    });
}

export async function seedList(uid: string, id: string, name: string, createdAt: string): Promise<void> {
  const t = Timestamp.fromDate(new Date(createdAt));
  await db().collection("users").doc(uid).collection("lists").doc(id).set({ name, createdAt: t, updatedAt: t });
}

/** 直接寫入一筆授權紀錄，回傳可用的 access token（授權流程本身由 oauth-flow.test.ts 涵蓋）。 */
export async function accessTokenFor(uid: string, scopes: readonly string[] = ["read", "write"]): Promise<string> {
  const token = `test-token-${uid}`;
  const now = Date.now();
  await db()
    .collection("oauthGrants")
    .doc(`grant-${uid}`)
    .set({
      uid,
      clientId: "https://claude.ai/oauth/client-metadata.json",
      clientHost: "claude.ai",
      scopes: [...scopes],
      resource: `${ORIGIN}/mcp`,
      createdAt: Timestamp.fromMillis(now),
      lastUsedAt: Timestamp.fromMillis(now),
      revokedAt: null,
      accessHash: sha256Hex(token),
      accessExpiresAt: Timestamp.fromMillis(now + 3600_000),
      refreshHash: sha256Hex(`refresh-${uid}`),
      prevRefreshHash: null,
      refreshExpiresAt: Timestamp.fromMillis(now + 86_400_000),
    });
  return token;
}

export interface ToolResult {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: Array<{ text?: string }>;
}

export async function rpc(token: string, body: Record<string, unknown>): Promise<{ result?: ToolResult & { tools?: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> }; error?: unknown }> {
  const response = await mcpPost(
    new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
    }),
  );
  const text = await response.text();
  const data = response.headers.get("content-type")?.includes("text/event-stream")
    ? (text.split("\n").find((line) => line.startsWith("data:"))?.slice(5) ?? "")
    : text;
  return JSON.parse(data) as { result?: ToolResult; error?: unknown };
}

export async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const response = await rpc(token, { method: "tools/call", params: { name, arguments: args } });
  if (response.result === undefined) return { isError: true, content: [{ text: JSON.stringify(response.error) }] };
  return response.result;
}
