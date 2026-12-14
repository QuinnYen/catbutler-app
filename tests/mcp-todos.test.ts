import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { todayTaipei } from "@/lib/date";
import { ORIGIN, accessTokenFor, callTool, db, rpc, seedList, seedTodo, type ToolResult } from "./mcp-helpers";
import { TOOL_SCOPES } from "@/server/mcp/tools";

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const today = todayTaipei();
const yesterday = shiftDate(today, -1);
const tomorrow = shiftDate(today, 1);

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
  it("註冊的 tools 與 scope 對照表一致，且read scope 的 tools 才標 readOnlyHint", async () => {
    const response = await rpc(alice, { method: "tools/list" });
    const tools = response.result?.tools ?? [];
    expect(tools.map((tool) => tool.name).sort()).toEqual(Object.keys(TOOL_SCOPES).sort());
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(TOOL_SCOPES[tool.name as keyof typeof TOOL_SCOPES] === "read");
    }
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

  it("view=important 只回已標記重要的未完成", async () => {
    await seedTodo("alice", "imp1", { title: "重要的事", important: true });
    await seedTodo("alice", "imp2", { title: "重要但完成了", important: true, done: true });
    expect(titles(await callTool(alice, "list_todos", { view: "important" }))).toEqual(["重要的事"]);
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
