import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/mcp/route";
import { addDays, weekdayOf } from "@/lib/daily-calc";
import { todayTaipei } from "@/lib/date";
import { dailyLogId } from "@/schemas/daily-input";
import { resetRateLimits } from "@/server/mcp/rate-limit";
import { ORIGIN, accessTokenFor, callTool, db, type ToolResult } from "./mcp-helpers";

interface Summary {
  id: string;
  title: string;
  note: string;
  weekdays: number[];
  startDate: string;
  inTrash: boolean;
  trashExpiresAt: string | null;
  scheduledOnDate: boolean;
  doneOnDate: boolean;
  streak: { days: number; capped: boolean };
  recent: Array<{ date: string; status: string }>;
}

const TODAY = todayTaipei();
const YESTERDAY = addDays(TODAY, -1);
const OTHER_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== weekdayOf(TODAY));

function dailyOf(result: ToolResult): Summary {
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent?.daily as Summary;
}

function message(result: ToolResult): string {
  expect(result.isError).toBe(true);
  return result.content?.[0]?.text ?? "";
}

async function logIds(uid: string): Promise<string[]> {
  const snap = await db().collection("users").doc(uid).collection("dailyLogs").get();
  return snap.docs.map((doc) => doc.id).sort();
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
    for (const col of ["dailies", "dailyLogs", "mcpActivity"]) {
      const snap = await db().collection("users").doc(uid).collection(col).get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
  }
  alice = await accessTokenFor("alice");
  bob = await accessTokenFor("bob");
});

describe("create_daily", () => {
  it("只給名稱就能新增：每天、今天開始；欄位與 App 寫入的完全一致", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "  早晨伸展  " }));
    expect(daily).toMatchObject({
      title: "早晨伸展",
      note: "",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      startDate: TODAY,
      inTrash: false,
      trashExpiresAt: null,
      scheduledOnDate: true,
      doneOnDate: false,
      streak: { days: 0, capped: false },
    });
    expect(daily.recent).toHaveLength(7);
    const raw = (await db().collection("users").doc("alice").collection("dailies").doc(daily.id).get()).data();
    expect(Object.keys(raw ?? {}).sort()).toEqual(["createdAt", "note", "order", "purgeAt", "startDate", "title", "updatedAt", "weekdays"]);
    expect(raw).toMatchObject({ order: "", purgeAt: null });
  });

  it("驗證失敗時回 isError 並說明原因，不寫入", async () => {
    expect(message(await callTool(alice, "create_daily", { title: "x", weekdays: [] }))).toContain("請至少選一個星期");
    expect(message(await callTool(alice, "create_daily", { title: "x", weekdays: [1, 1] }))).toContain("星期不可重複");
    expect(message(await callTool(alice, "create_daily", { title: "x", startDate: "2026-02-30" }))).toContain("日期");
    expect((await db().collection("users").doc("alice").collection("dailies").get()).size).toBe(0);
    expect(await activity("alice")).toEqual([]);
  });

  it("寫入稽核只記欄位名稱，不記內容", async () => {
    await callTool(alice, "create_daily", { title: "秘密內容", note: "更秘密" });
    const logs = await activity("alice");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ tool: "create_daily", clientHost: "claude.ai" });
    expect(logs[0]?.fields).toEqual(["title", "note"]);
    expect(JSON.stringify(logs[0])).not.toContain("秘密");
  });
});

describe("list_dailies 與 get_daily", () => {
  it("預設只列今天有排程的項目，並回報已打卡數", async () => {
    const every = dailyOf(await callTool(alice, "create_daily", { title: "每天" }));
    const other = dailyOf(await callTool(alice, "create_daily", { title: "別的日子", weekdays: OTHER_WEEKDAYS }));
    await callTool(alice, "set_daily_done", { id: every.id, done: true });
    const result = await callTool(alice, "list_dailies");
    const out = result.structuredContent as { date: string; dailies: Summary[]; scheduledCount: number; doneCount: number };
    expect(out.date).toBe(TODAY);
    expect(out.dailies.map((d) => d.title)).toEqual(["每天"]);
    expect(out.dailies[0]).toMatchObject({ doneOnDate: true, streak: { days: 1 } });
    expect(out).toMatchObject({ scheduledCount: 1, doneCount: 1 });

    const all = (await callTool(alice, "list_dailies", { scope: "all" })).structuredContent as { dailies: Summary[] };
    expect(all.dailies.map((d) => d.title).sort()).toEqual(["別的日子", "每天"]);
    expect(all.dailies.find((d) => d.id === other.id)?.scheduledOnDate).toBe(false);
  });

  it("可查過去某一天；超出範圍回錯誤", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天", startDate: addDays(TODAY, -10) }));
    await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: YESTERDAY });
    const out = (await callTool(alice, "list_dailies", { date: YESTERDAY })).structuredContent as { dailies: Summary[]; doneCount: number };
    expect(out.dailies[0]?.doneOnDate).toBe(true);
    expect(out.doneCount).toBe(1);
    expect(message(await callTool(alice, "list_dailies", { date: addDays(TODAY, 1) }))).toContain("今天或之前");
    expect(message(await callTool(alice, "list_dailies", { date: addDays(TODAY, -120) }))).toContain("今天或之前");
  });

  it("垃圾桶內的預設不列，includeTrash 才列；已過期的視同不存在", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "要丟的" }));
    await callTool(alice, "trash_daily", { id: daily.id });
    expect(((await callTool(alice, "list_dailies", { scope: "all" })).structuredContent as { dailies: Summary[] }).dailies).toEqual([]);
    const withTrash = (await callTool(alice, "list_dailies", { scope: "all", includeTrash: true })).structuredContent as { dailies: Summary[]; scheduledCount: number };
    expect(withTrash.dailies.map((d) => d.inTrash)).toEqual([true]);
    expect(withTrash.scheduledCount).toBe(0);
    await db().collection("users").doc("alice").collection("dailies").doc(daily.id).update({ purgeAt: Timestamp.fromMillis(Date.now() - 1000) });
    expect(((await callTool(alice, "list_dailies", { scope: "all", includeTrash: true })).structuredContent as { dailies: Summary[] }).dailies).toEqual([]);
    expect(message(await callTool(alice, "get_daily", { id: daily.id }))).toBe("找不到這個每日項目");
    expect(message(await callTool(alice, "restore_daily", { id: daily.id }))).toBe("找不到這個每日項目");
  });

  it("get_daily：歷史、完成率與連續天數", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天", startDate: addDays(TODAY, -3) }));
    await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: addDays(TODAY, -2) });
    await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: YESTERDAY });
    const out = (await callTool(alice, "get_daily", { id: daily.id, days: 5 })).structuredContent as {
      daily: Summary;
      history: Array<{ date: string; status: string }>;
      stats: { scheduled: number; done: number; ratePercent: number | null };
    };
    expect(out.history.map((h) => h.status)).toEqual(["off", "missed", "done", "done", "pending"]);
    expect(out.stats).toEqual({ scheduled: 3, done: 2, ratePercent: 67 });
    expect(out.daily.streak).toEqual({ days: 2, capped: false });
  });
});

describe("set_daily_done", () => {
  it("打卡寫入固定 id 的紀錄，重複呼叫與取消都是冪等", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天" }));
    const first = dailyOf(await callTool(alice, "set_daily_done", { id: daily.id, done: true }));
    expect(first).toMatchObject({ doneOnDate: true, streak: { days: 1 } });
    await callTool(alice, "set_daily_done", { id: daily.id, done: true });
    expect(await logIds("alice")).toEqual([dailyLogId(daily.id, TODAY)]);
    const raw = (await db().collection("users").doc("alice").collection("dailyLogs").doc(dailyLogId(daily.id, TODAY)).get()).data();
    expect(Object.keys(raw ?? {}).sort()).toEqual(["dailyId", "date", "doneAt"]);
    expect(raw).toMatchObject({ dailyId: daily.id, date: TODAY });
    dailyOf(await callTool(alice, "set_daily_done", { id: daily.id, done: false }));
    dailyOf(await callTool(alice, "set_daily_done", { id: daily.id, done: false }));
    expect(await logIds("alice")).toEqual([]);
    // 稽核：建立、打卡（有改）、重複打卡（沒改）、取消（有改）、重複取消（沒改）
    const fields = (await activity("alice")).filter((a) => a.tool === "set_daily_done").map((a) => (a.fields as string[]).length);
    expect(fields.sort()).toEqual([0, 0, 1, 1]);
  });

  it("可補打卡到 7 天前；更早、未來、開始日期之前、沒有排程都回錯誤", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天", startDate: addDays(TODAY, -30) }));
    dailyOf(await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: addDays(TODAY, -7) }));
    expect(message(await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: addDays(TODAY, -8) }))).toContain("補打卡");
    expect(message(await callTool(alice, "set_daily_done", { id: daily.id, done: true, date: addDays(TODAY, 1) }))).toContain("未來");
    const late = dailyOf(await callTool(alice, "create_daily", { title: "晚開始", startDate: TODAY }));
    expect(message(await callTool(alice, "set_daily_done", { id: late.id, done: true, date: YESTERDAY }))).toContain("開始日期");
    const other = dailyOf(await callTool(alice, "create_daily", { title: "別的日子", weekdays: OTHER_WEEKDAYS }));
    expect(message(await callTool(alice, "set_daily_done", { id: other.id, done: true }))).toContain("沒有排程");
    expect(await logIds("alice")).toEqual([dailyLogId(daily.id, addDays(TODAY, -7))]);
  });

  it("垃圾桶內的不能打卡", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天" }));
    await callTool(alice, "trash_daily", { id: daily.id });
    expect(message(await callTool(alice, "set_daily_done", { id: daily.id, done: true }))).toContain("垃圾桶");
    expect(await logIds("alice")).toEqual([]);
  });
});

describe("update_daily、trash_daily、restore_daily", () => {
  it("只改傳入的欄位；合併後整份重新驗證", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "伸展", note: "舊備註" }));
    const updated = dailyOf(await callTool(alice, "update_daily", { id: daily.id, weekdays: [1, 3, 5] }));
    expect(updated).toMatchObject({ title: "伸展", note: "舊備註", weekdays: [1, 3, 5] });
    expect(message(await callTool(alice, "update_daily", { id: daily.id, weekdays: [] }))).toContain("請至少選一個星期");
    expect(message(await callTool(alice, "update_daily", { id: daily.id, title: "" }))).toContain("請輸入名稱");
    expect(dailyOf(await callTool(alice, "get_daily", { id: daily.id })).weekdays).toEqual([1, 3, 5]);
  });

  it("丟垃圾桶與還原冪等，垃圾桶內不能修改，歷史保留，purgeAt 約為 30 天後", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天" }));
    await callTool(alice, "set_daily_done", { id: daily.id, done: true });
    const trashed = dailyOf(await callTool(alice, "trash_daily", { id: daily.id }));
    expect(trashed.inTrash).toBe(true);
    const days = (Date.parse(trashed.trashExpiresAt ?? "") - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    expect(dailyOf(await callTool(alice, "trash_daily", { id: daily.id })).trashExpiresAt).toBe(trashed.trashExpiresAt);
    expect(message(await callTool(alice, "update_daily", { id: daily.id, title: "改" }))).toContain("垃圾桶");
    expect(dailyOf(await callTool(alice, "get_daily", { id: daily.id })).inTrash).toBe(true);
    const restored = dailyOf(await callTool(alice, "restore_daily", { id: daily.id }));
    expect(restored).toMatchObject({ inTrash: false, trashExpiresAt: null, doneOnDate: true, streak: { days: 1 } });
    expect(dailyOf(await callTool(alice, "restore_daily", { id: daily.id })).inTrash).toBe(false);
    expect(await logIds("alice")).toEqual([dailyLogId(daily.id, TODAY)]);
  });
});

describe("使用者隔離與 scope", () => {
  it("Bob 的授權碰不到 Alice 的項目，每個 tool 都是「找不到」", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "Alice 的習慣" }));
    for (const [tool, args] of [
      ["get_daily", { id: daily.id }],
      ["update_daily", { id: daily.id, title: "駭" }],
      ["set_daily_done", { id: daily.id, done: true }],
      ["trash_daily", { id: daily.id }],
      ["restore_daily", { id: daily.id }],
    ] as const) {
      expect(message(await callTool(bob, tool, args)), tool).toBe("找不到這個每日項目");
    }
    expect(await logIds("alice")).toEqual([]);
    expect(await logIds("bob")).toEqual([]);
    const bobList = (await callTool(bob, "list_dailies", { scope: "all", includeTrash: true })).structuredContent as { dailies: Summary[] };
    expect(bobList.dailies).toEqual([]);
    const after = dailyOf(await callTool(alice, "get_daily", { id: daily.id }));
    expect(after).toMatchObject({ title: "Alice 的習慣", inTrash: false });
  });

  it("只有 read scope 的授權：可讀取，寫入被 403 擋下", async () => {
    const daily = dailyOf(await callTool(alice, "create_daily", { title: "每天" }));
    const readOnly = await accessTokenFor("alice", ["read"]);
    expect((await callTool(readOnly, "list_dailies")).isError).toBeFalsy();
    const response = await mcpPost(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${readOnly}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "set_daily_done", arguments: { id: daily.id, done: true } } }),
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate") ?? "").toContain("insufficient_scope");
    expect(await logIds("alice")).toEqual([]);
  });
});
