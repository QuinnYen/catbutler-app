import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetRateLimits, RATE_LIMITS } from "@/server/mcp/rate-limit";
import { ORIGIN, accessTokenFor, callTool, db, rpc, seedList, seedTodo, type ToolResult } from "./mcp-helpers";

interface Detail {
  id: string;
  title: string;
  note: string;
  dueDate: string | null;
  dueTime: string | null;
  listId: string | null;
  listName: string | null;
  important: boolean;
  done: boolean;
  doneAt: string | null;
  inTrash: boolean;
  reminders: Array<{ amount: number; unit: string; at: string | null }>;
}

function todoOf(result: ToolResult): Detail {
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent?.todo as Detail;
}

function message(result: ToolResult): string {
  expect(result.isError).toBe(true);
  return result.content?.[0]?.text ?? "";
}

async function rawTodo(uid: string, id: string) {
  const snap = await db().collection("users").doc(uid).collection("todos").doc(id).get();
  return snap.exists ? snap.data() : undefined;
}

async function activity(uid: string) {
  const snap = await db().collection("users").doc(uid).collection("mcpActivity").get();
  return snap.docs.map((doc) => doc.data());
}

let alice = "";
let bob = "";

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
  process.env.OAUTH_ALLOWED_CLIENT_HOSTS = "claude.ai";
});

beforeEach(async () => {
  resetRateLimits();
  const grants = await db().collection("oauthGrants").get();
  await Promise.all(grants.docs.map((doc) => doc.ref.delete()));
  for (const uid of ["alice", "bob"]) {
    for (const col of ["todos", "lists", "mcpActivity"]) {
      const snap = await db().collection("users").doc(uid).collection(col).get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
  }
  await seedList("alice", "work", "工作", "2026-12-01T00:00:00Z");
  await seedList("bob", "bobwork", "Bob 的分類", "2026-12-01T00:00:00Z");
  await seedTodo("alice", "a1", { title: "Alice 的事", dueDate: "2026-12-20", listId: "work" });
  await seedTodo("bob", "b1", { title: "Bob 的事", note: "bob only" });
  alice = await accessTokenFor("alice");
  bob = await accessTokenFor("bob");
});

describe("scope", () => {
  it("只有 read scope 的授權呼叫寫入 tool 會得到 403 insufficient_scope", async () => {
    const readOnly = await accessTokenFor("alice", ["read"]);
    const response = await (await import("@/app/mcp/route")).POST(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${readOnly}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_todo", arguments: { title: "x" } } }),
      }),
    );
    expect(response.status).toBe(403);
    const header = response.headers.get("www-authenticate") ?? "";
    expect(header).toContain("insufficient_scope");
    expect(header).toContain('scope="read write"');
    expect(header).toContain("resource_metadata");
    expect(await rawTodo("alice", "a1")).toBeDefined();
    expect((await db().collection("users").doc("alice").collection("todos").get()).size).toBe(1);
  });
});

describe("create_todo", () => {
  it("只給標題就能新增，其餘用預設值，欄位與 App 寫入的完全一致", async () => {
    const todo = todoOf(await callTool(alice, "create_todo", { title: "  買牛奶  " }));
    expect(todo).toMatchObject({ title: "買牛奶", note: "", dueDate: null, listId: null, done: false, inTrash: false });
    const raw = await rawTodo("alice", todo.id);
    expect(Object.keys(raw ?? {}).sort()).toEqual(
      ["createdAt", "done", "doneAt", "dueDate", "dueTime", "important", "listId", "location", "note", "order", "purgeAt", "reminders", "repeat", "title", "updatedAt"],
    );
    expect(raw).toMatchObject({ important: false, order: "", purgeAt: null, doneAt: null, repeat: null });
  });

  it("可標記與取消重要", async () => {
    const created = todoOf(await callTool(alice, "create_todo", { title: "交報告", important: true }));
    expect(created.important).toBe(true);
    const cleared = todoOf(await callTool(alice, "update_todo", { id: created.id, important: false }));
    expect(cleared.important).toBe(false);
  });

  it("可設定日期、時間、提醒與分類", async () => {
    const todo = todoOf(
      await callTool(alice, "create_todo", {
        title: "開會",
        dueDate: "2026-12-25",
        dueTime: "18:00",
        reminders: [{ amount: 1, unit: "hour", at: null }],
        listId: "work",
      }),
    );
    expect(todo).toMatchObject({ dueDate: "2026-12-25", dueTime: "18:00", listId: "work", listName: "工作" });
    expect(todo.reminders).toEqual([{ amount: 1, unit: "hour", at: null }]);
  });

  it("驗證失敗時回 isError 並說明原因，不寫入", async () => {
    expect(message(await callTool(alice, "create_todo", { title: "x", dueTime: "10:00" }))).toContain("請先選日期");
    expect(
      message(await callTool(alice, "create_todo", { title: "x", dueDate: "2026-12-25", reminders: [{ amount: 5, unit: "minute", at: null }] })),
    ).toContain("需要先設定時間");
    expect(message(await callTool(alice, "create_todo", { title: "x", listId: "nosuchlist" }))).toBe("找不到這個分類");
    expect((await db().collection("users").doc("alice").collection("todos").get()).size).toBe(1);
    expect(await activity("alice")).toEqual([]);
  });
});

describe("update_todo", () => {
  it("只改傳入的欄位，其餘維持原樣；null 代表清除", async () => {
    const updated = todoOf(await callTool(alice, "update_todo", { id: "a1", dueDate: "2026-12-22", note: "新備註" }));
    expect(updated).toMatchObject({ title: "Alice 的事", dueDate: "2026-12-22", note: "新備註", listId: "work" });
    const cleared = todoOf(await callTool(alice, "update_todo", { id: "a1", listId: null, dueDate: null }));
    expect(cleared).toMatchObject({ dueDate: null, listId: null });
  });

  it("合併後整份重新驗證：有時間的待辦不能只清掉日期", async () => {
    await callTool(alice, "update_todo", { id: "a1", dueTime: "09:00" });
    expect(message(await callTool(alice, "update_todo", { id: "a1", dueDate: null }))).toContain("請先選日期");
    expect((await rawTodo("alice", "a1"))?.dueDate).toBe("2026-12-20");
  });

  it("垃圾桶內的待辦不能修改；不存在的 id 回找不到", async () => {
    await callTool(alice, "trash_todo", { id: "a1" });
    expect(message(await callTool(alice, "update_todo", { id: "a1", title: "改" }))).toBe("這筆待辦在垃圾桶，請先還原");
    expect(message(await callTool(alice, "update_todo", { id: "zzz", title: "改" }))).toBe("找不到這筆待辦");
  });

  it("id 夾帶路徑字元會被拒絕", async () => {
    const result = await callTool(alice, "update_todo", { id: "../../bob/todos/b1", title: "改" });
    expect(result.isError).toBe(true);
    expect((await rawTodo("bob", "b1"))?.title).toBe("Bob 的事");
  });
});

describe("set_todo_done、trash_todo、restore_todo", () => {
  it("完成與取消完成，重複完成不會重設完成時間", async () => {
    const first = todoOf(await callTool(alice, "set_todo_done", { id: "a1", done: true }));
    expect(first.done).toBe(true);
    expect(first.doneAt).not.toBeNull();
    const again = todoOf(await callTool(alice, "set_todo_done", { id: "a1", done: true }));
    expect(again.doneAt).toBe(first.doneAt);
    expect(todoOf(await callTool(alice, "set_todo_done", { id: "a1", done: false }))).toMatchObject({ done: false, doneAt: null });
  });

  it("刪除是丟進垃圾桶並保留 30 天，可還原", async () => {
    const trashed = todoOf(await callTool(alice, "trash_todo", { id: "a1" }));
    expect(trashed.inTrash).toBe(true);
    const purge = (await rawTodo("alice", "a1"))?.purgeAt as Timestamp;
    const days = (purge.toMillis() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    const again = (await rawTodo("alice", "a1"))?.purgeAt as Timestamp;
    await callTool(alice, "trash_todo", { id: "a1" });
    expect(((await rawTodo("alice", "a1"))?.purgeAt as Timestamp).toMillis()).toBe(again.toMillis());
    expect(todoOf(await callTool(alice, "restore_todo", { id: "a1" })).inTrash).toBe(false);
    expect((await rawTodo("alice", "a1"))?.purgeAt).toBeNull();
  });

  it("垃圾桶保留期已過的待辦視同不存在", async () => {
    await seedTodo("alice", "gone", { title: "過期", purgeAt: new Date(Date.now() - 3600_000) });
    for (const tool of ["restore_todo", "trash_todo"]) {
      expect(message(await callTool(alice, tool, { id: "gone" }))).toBe("找不到這筆待辦");
    }
    expect(message(await callTool(alice, "set_todo_done", { id: "gone", done: true }))).toBe("找不到這筆待辦");
  });
});

describe("分類", () => {
  it("新增與改名", async () => {
    const created = (await callTool(alice, "create_category", { name: "  旅行 " })).structuredContent?.category as { id: string; name: string };
    expect(created.name).toBe("旅行");
    const renamed = (await callTool(alice, "rename_category", { id: created.id, name: "出遊" })).structuredContent?.category as { name: string };
    expect(renamed.name).toBe("出遊");
    expect(message(await callTool(alice, "rename_category", { id: "nosuch", name: "x" }))).toBe("找不到這個分類");
    expect(message(await callTool(alice, "create_category", { name: "" }))).toBeTruthy();
  });
});

describe("多使用者隔離", () => {
  it("Alice 不能修改、完成、刪除、還原 Bob 的待辦，Bob 的資料不變", async () => {
    const before = await rawTodo("bob", "b1");
    expect(message(await callTool(alice, "update_todo", { id: "b1", title: "被改" }))).toBe("找不到這筆待辦");
    expect(message(await callTool(alice, "set_todo_done", { id: "b1", done: true }))).toBe("找不到這筆待辦");
    expect(message(await callTool(alice, "trash_todo", { id: "b1" }))).toBe("找不到這筆待辦");
    expect(message(await callTool(alice, "restore_todo", { id: "b1" }))).toBe("找不到這筆待辦");
    expect(message(await callTool(alice, "rename_category", { id: "bobwork", name: "被改" }))).toBe("找不到這個分類");
    expect(await rawTodo("bob", "b1")).toEqual(before);
    expect(await activity("bob")).toEqual([]);
  });

  it("Alice 不能把待辦掛到 Bob 的分類", async () => {
    expect(message(await callTool(alice, "create_todo", { title: "x", listId: "bobwork" }))).toBe("找不到這個分類");
    expect(message(await callTool(alice, "update_todo", { id: "a1", listId: "bobwork" }))).toBe("找不到這個分類");
    expect((await rawTodo("alice", "a1"))?.listId).toBe("work");
  });

  it("新增的待辦只出現在自己的帳號", async () => {
    const todo = todoOf(await callTool(bob, "create_todo", { title: "Bob 新增" }));
    expect(await rawTodo("alice", todo.id)).toBeUndefined();
    expect(await rawTodo("bob", todo.id)).toBeDefined();
  });
});

describe("稽核紀錄", () => {
  it("每次寫入留下一筆：只有欄位名稱，沒有內容", async () => {
    await callTool(alice, "update_todo", { id: "a1", title: "機密標題", note: "機密備註" });
    await callTool(alice, "set_todo_done", { id: "a1", done: true });
    const logs = await activity("alice");
    expect(logs).toHaveLength(2);
    const update = logs.find((log) => log.tool === "update_todo");
    expect(update).toMatchObject({ grantId: "grant-alice", clientHost: "claude.ai", targetId: "a1" });
    expect((update?.fields as string[]).sort()).toEqual(["note", "title"]);
    expect(update?.expiresAt).toBeInstanceOf(Timestamp);
    expect(JSON.stringify(logs)).not.toContain("機密");
  });

  it("沒有實際變更（冪等）時 fields 為空", async () => {
    await callTool(alice, "restore_todo", { id: "a1" });
    const logs = await activity("alice");
    expect(logs).toHaveLength(1);
    expect(logs[0]?.fields).toEqual([]);
  });
});

describe("速率限制", () => {
  it("超過寫入上限後回 isError，不再寫入；別的授權不受影響", async () => {
    for (let i = 0; i < RATE_LIMITS.write; i += 1) {
      expect((await callTool(alice, "set_todo_done", { id: "a1", done: i % 2 === 0 })).isError).toBeFalsy();
    }
    const blocked = await callTool(alice, "create_todo", { title: "超量" });
    expect(message(blocked)).toContain("操作太頻繁");
    expect((await db().collection("users").doc("alice").collection("todos").get()).size).toBe(1);
    expect((await callTool(bob, "create_todo", { title: "不受影響" })).isError).toBeFalsy();
    expect((await callTool(alice, "list_todos")).isError).toBeFalsy();
  });
});

describe("tools/list", () => {
  it("寫入 tools 標 readOnlyHint=false，且沒有永久刪除類 tool", async () => {
    const tools = (await rpc(alice, { method: "tools/list" })).result?.tools ?? [];
    const names = tools.map((tool) => tool.name);
    for (const name of ["create_todo", "update_todo", "set_todo_done", "trash_todo", "restore_todo", "create_category", "rename_category"]) {
      expect(tools.find((tool) => tool.name === name)?.annotations?.readOnlyHint, name).toBe(false);
    }
    expect(names.filter((name) => /delete|purge|empty/.test(name))).toEqual([]);
  });
});
