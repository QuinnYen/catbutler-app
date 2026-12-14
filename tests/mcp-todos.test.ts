import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/mcp/route";
import { todayTaipei } from "@/lib/date";
import { getAdminApp } from "@/lib/session";
import { sha256Hex } from "@/server/oauth/crypto";
import { TOOL_SCOPES } from "@/server/mcp/tools";

const ORIGIN = "https://catbutler.test";

function db() {
  return getFirestore(getAdminApp());
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const today = todayTaipei();
const yesterday = shiftDate(today, -1);
const tomorrow = shiftDate(today, 1);

interface SeedTodo {
  title: string;
  note?: string;
  location?: string;
  dueDate?: string | null;
  dueTime?: string | null;
  listId?: string | null;
  done?: boolean;
  purgeAt?: Date | null;
  createdAt?: Date;
}

async function seedTodo(uid: string, id: string, todo: SeedTodo): Promise<void> {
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
      order: "",
      purgeAt: todo.purgeAt === undefined || todo.purgeAt === null ? null : Timestamp.fromDate(todo.purgeAt),
      done: todo.done ?? false,
      doneAt: todo.done ? created : null,
      createdAt: created,
      updatedAt: created,
    });
}

async function seedList(uid: string, id: string, name: string, createdAt: string): Promise<void> {
  const t = Timestamp.fromDate(new Date(createdAt));
  await db().collection("users").doc(uid).collection("lists").doc(id).set({ name, createdAt: t, updatedAt: t });
}

/** 直接寫入一筆授權紀錄，回傳可用的 access token（授權流程本身由 oauth-flow.test.ts 涵蓋）。 */
async function accessTokenFor(uid: string): Promise<string> {
  const token = `test-token-${uid}`;
  const now = Date.now();
  await db()
    .collection("oauthGrants")
    .doc(`grant-${uid}`)
    .set({
      uid,
      clientId: "https://claude.ai/oauth/client-metadata.json",
      clientHost: "claude.ai",
      scopes: ["read"],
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

interface ToolResult {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: Array<{ text?: string }>;
}

async function rpc(token: string, body: Record<string, unknown>): Promise<{ result?: ToolResult & { tools?: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }> }; error?: unknown }> {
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

async function callTool(token: string, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const response = await rpc(token, { method: "tools/call", params: { name, arguments: args } });
  if (response.result === undefined) return { isError: true, content: [{ text: JSON.stringify(response.error) }] };
  return response.result;
}

function titles(result: ToolResult, key = "todos"): string[] {
  const list = result.structuredContent?.[key] as Array<{ title: string }> | undefined;
  return (list ?? []).map((todo) => todo.title);
}

let alice = "";
let bob = "";

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
  process.env.OAUTH_ALLOWED_CLIENT_HOSTS = "claude.ai";
});

beforeEach(async () => {
  for (const name of ["oauthGrants"]) {
    const snap = await db().collection(name).get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
  for (const uid of ["alice", "bob"]) {
    for (const col of ["todos", "lists"]) {
      const snap = await db().collection("users").doc(uid).collection(col).get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
  }
  await seedList("alice", "work", "工作", "2026-12-01T00:00:00Z");
  await seedList("alice", "home", "家事", "2026-12-02T00:00:00Z");
  const longNote = "備".repeat(300);
  await seedTodo("alice", "overdue1", { title: "交報告", dueDate: yesterday, listId: "work", note: longNote });
  await seedTodo("alice", "today1", { title: "買牛奶", dueDate: today, dueTime: "18:00", listId: "home", location: "全聯" });
  await seedTodo("alice", "today2", { title: "ＡＢＣ會議", dueDate: today, dueTime: "09:00", listId: "work" });
  await seedTodo("alice", "future1", { title: "訂機票", dueDate: tomorrow });
  await seedTodo("alice", "nodate1", { title: "整理書櫃" });
  await seedTodo("alice", "done1", { title: "已完成的事", dueDate: yesterday, done: true, listId: "work" });
  await seedTodo("alice", "trash1", { title: "丟掉的事", dueDate: today, purgeAt: new Date(Date.now() + 10 * 86_400_000) });
  await seedTodo("alice", "expired1", { title: "已過期的垃圾", purgeAt: new Date(Date.now() - 3600_000) });
  await seedTodo("bob", "bobtodo", { title: "Bob 的祕密", dueDate: today, note: "bob only" });
  await seedList("bob", "bobwork", "Bob 的分類", "2026-12-01T00:00:00Z");
  alice = await accessTokenFor("alice");
  bob = await accessTokenFor("bob");
});

describe("tools/list", () => {
  it("註冊的 tools 與 scope 對照表一致，且唯讀 tools 都標 readOnlyHint", async () => {
    const response = await rpc(alice, { method: "tools/list" });
    const tools = response.result?.tools ?? [];
    expect(tools.map((tool) => tool.name).sort()).toEqual(Object.keys(TOOL_SCOPES).sort());
    expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
  });
});

describe("get_today", () => {
  it("分成逾期與今天，不含已完成與垃圾桶", async () => {
    const result = await callTool(alice, "get_today");
    expect(result.structuredContent?.date).toBe(today);
    expect(titles(result, "overdue")).toEqual(["交報告"]);
    expect(titles(result, "today")).toEqual(["ＡＢＣ會議", "買牛奶"]);
  });
});

describe("list_todos", () => {
  it("預設為全部未完成，不含垃圾桶與已過期的垃圾", async () => {
    const result = await callTool(alice, "list_todos");
    expect(titles(result)).toEqual(["交報告", "ＡＢＣ會議", "買牛奶", "訂機票", "整理書櫃"]);
    expect(result.structuredContent?.total).toBe(5);
  });

  it("view=done 只回已完成", async () => {
    expect(titles(await callTool(alice, "list_todos", { view: "done" }))).toEqual(["已完成的事"]);
  });

  it("可依分類、未分類與日期範圍篩選", async () => {
    expect(titles(await callTool(alice, "list_todos", { listId: "work" }))).toEqual(["交報告", "ＡＢＣ會議"]);
    expect(titles(await callTool(alice, "list_todos", { listId: "none" }))).toEqual(["訂機票", "整理書櫃"]);
    expect(titles(await callTool(alice, "list_todos", { dueFrom: today, dueTo: today }))).toEqual(["ＡＢＣ會議", "買牛奶"]);
  });

  it("limit 截斷時 total 仍是全部筆數；備註只有預覽", async () => {
    const result = await callTool(alice, "list_todos", { limit: 1 });
    expect(titles(result)).toEqual(["交報告"]);
    expect(result.structuredContent?.total).toBe(5);
    const first = (result.structuredContent?.todos as Array<{ notePreview: string; listName: string }>)[0];
    expect(first?.notePreview.length).toBeLessThan(130);
    expect(first?.notePreview.endsWith("…")).toBe(true);
    expect(first?.listName).toBe("工作");
  });

  it("不合法的 listId 被擋下", async () => {
    const result = await callTool(alice, "list_todos", { listId: "a/b" });
    expect(result.isError).toBe(true);
  });
});

describe("search_todos", () => {
  it("全形半形視為相同，含已完成、不含垃圾桶", async () => {
    expect(titles(await callTool(alice, "search_todos", { query: "abc" }))).toEqual(["ＡＢＣ會議"]);
    expect(titles(await callTool(alice, "search_todos", { query: "完成" }))).toEqual(["已完成的事"]);
    expect(titles(await callTool(alice, "search_todos", { query: "丟掉" }))).toEqual([]);
  });

  it("可比對地點與分類名稱，includeDone=false 排除已完成", async () => {
    expect(titles(await callTool(alice, "search_todos", { query: "全聯" }))).toEqual(["買牛奶"]);
    expect(titles(await callTool(alice, "search_todos", { query: "工作" }))).toEqual(["交報告", "ＡＢＣ會議", "已完成的事"]);
    expect(titles(await callTool(alice, "search_todos", { query: "工作", includeDone: false }))).toEqual(["交報告", "ＡＢＣ會議"]);
  });
});

describe("get_todo", () => {
  it("回完整備註", async () => {
    const result = await callTool(alice, "get_todo", { id: "overdue1" });
    const todo = result.structuredContent?.todo as { note: string; listName: string };
    expect(todo.note).toBe("備".repeat(300));
    expect(todo.listName).toBe("工作");
  });

  it("垃圾桶內的待辦標示 inTrash；已過期的垃圾視同不存在", async () => {
    const trashed = (await callTool(alice, "get_todo", { id: "trash1" })).structuredContent?.todo as {
      inTrash: boolean;
      trashExpiresAt: string | null;
    };
    expect(trashed.inTrash).toBe(true);
    expect(trashed.trashExpiresAt).not.toBeNull();
    expect((await callTool(alice, "get_todo", { id: "expired1" })).isError).toBe(true);
  });

  it("不存在的 id 與不合法的 id 都是錯誤", async () => {
    expect((await callTool(alice, "get_todo", { id: "nope" })).isError).toBe(true);
    expect((await callTool(alice, "get_todo", { id: "../users/bob" })).isError).toBe(true);
  });
});

describe("list_categories 與 list_trash", () => {
  it("分類依建立時間排列並計算未完成數", async () => {
    const result = await callTool(alice, "list_categories");
    expect(result.structuredContent?.categories).toEqual([
      { id: "work", name: "工作", openCount: 2 },
      { id: "home", name: "家事", openCount: 1 },
    ]);
  });

  it("垃圾桶只列尚未到期的", async () => {
    const result = await callTool(alice, "list_trash");
    expect(titles(result)).toEqual(["丟掉的事"]);
    expect(result.structuredContent?.total).toBe(1);
  });
});

describe("使用者隔離", () => {
  it("A 的 token 看不到也拿不到 B 的資料", async () => {
    const everything = [
      await callTool(alice, "get_today"),
      await callTool(alice, "list_todos", { view: "done" }),
      await callTool(alice, "list_todos"),
      await callTool(alice, "search_todos", { query: "Bob" }),
      await callTool(alice, "search_todos", { query: "bob only" }),
      await callTool(alice, "list_categories"),
      await callTool(alice, "list_trash"),
    ];
    expect(JSON.stringify(everything)).not.toContain("Bob");
    expect(JSON.stringify(everything)).not.toContain("bob only");
    const byId = await callTool(alice, "get_todo", { id: "bobtodo" });
    expect(byId.isError).toBe(true);
    expect(JSON.stringify(byId)).not.toContain("Bob");
  });

  it("B 的 token 只看得到自己的", async () => {
    expect(titles(await callTool(bob, "list_todos"))).toEqual(["Bob 的祕密"]);
    expect((await callTool(bob, "get_todo", { id: "overdue1" })).isError).toBe(true);
    expect(JSON.stringify(await callTool(bob, "list_categories"))).not.toContain("工作");
  });
});
