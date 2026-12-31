import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TRIP_MAX_TRIPS } from "@/schemas/trip-input";
import { resetRateLimits } from "@/server/mcp/rate-limit";
import { ORIGIN, accessTokenFor, callTool, db, type ToolResult } from "./mcp-helpers";

interface Item {
  id: string;
  type: string;
  title: string;
  bookingRef: string;
  hidden: boolean;
  startTime: string | null;
  from: string;
}
interface Detail {
  id: string;
  title: string;
  visibility: string;
  showCosts: boolean;
  inTrash: boolean;
  updatedAt: string;
  appUrl: string;
  days: Array<{ title: string; items: Item[] }>;
}
interface Written {
  ok: boolean;
  tripId: string;
  appUrl: string;
  dayCount: number;
  itemCount: number;
  updatedAt: string;
  warnings: Array<{ path: string; code: string }>;
}
interface ErrorBody {
  ok: false;
  errorCount: number;
  errors: Array<{ path: string; code: string; message: string; hint?: string }>;
}

function written(result: ToolResult): Written {
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent as unknown as Written;
}

function errors(result: ToolResult): ErrorBody {
  expect(result.isError).toBe(true);
  return JSON.parse(result.content?.[0]?.text ?? "{}") as ErrorBody;
}

function text(result: ToolResult): string {
  expect(result.isError).toBe(true);
  return result.content?.[0]?.text ?? "";
}

async function detail(token: string, id: string): Promise<Detail> {
  const result = await callTool(token, "get_trip", { id });
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return (result.structuredContent as { trip: Detail }).trip;
}

async function tripDocs(uid: string) {
  const snap = await db().collection("users").doc(uid).collection("trips").get();
  return snap.docs;
}

async function activity(uid: string) {
  const snap = await db().collection("users").doc(uid).collection("mcpActivity").get();
  return snap.docs.map((doc) => doc.data());
}

const KYOTO = {
  title: "京都三天兩夜",
  destination: "京都",
  startDate: "2027-03-14",
  days: [
    {
      title: "抵達",
      items: [
        { type: "transport", title: "HARUKA 到京都", startTime: "13:00", from: "關西機場", to: "京都", cost: { amount: 3200, currency: "JPY" } },
        { type: "lodging", title: "京都駅前飯店", nights: 2, bookingRef: "SECRET-BOOKING", address: "SECRET-ADDRESS" },
        { type: "other", title: "私下碰面", hidden: true },
      ],
    },
    { items: [{ type: "sight", title: "伏見稻荷大社", startTime: "08:00" }] },
  ],
};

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
    for (const col of ["trips", "mcpActivity"]) {
      const snap = await db().collection("users").doc(uid).collection(col).get();
      await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
    }
  }
  alice = await accessTokenFor("alice");
  bob = await accessTokenFor("bob");
});

describe("create_trip", () => {
  it("整份匯入：永遠是 private、id 由伺服器產生、欄位與 App 寫入的一致", async () => {
    const out = written(await callTool(alice, "create_trip", KYOTO));
    expect(out).toMatchObject({ ok: true, dayCount: 2, itemCount: 4 });
    expect(out.appUrl).toBe(`${ORIGIN}/app/trips?id=${out.tripId}`);
    const raw = (await db().collection("users").doc("alice").collection("trips").doc(out.tripId).get()).data();
    expect(Object.keys(raw ?? {}).sort()).toEqual(
      ["color", "createdAt", "currency", "days", "destination", "purgeAt", "shareId", "showCosts", "startDate", "summary", "title", "updatedAt", "visibility"],
    );
    expect(raw).toMatchObject({ visibility: "private", shareId: null, purgeAt: null, showCosts: false, currency: "TWD", color: "mint", summary: "" });
    const trip = await detail(alice, out.tripId);
    expect(trip.days[0]?.items.map((i) => i.id).every((id) => /^[a-z0-9]{8}$/.test(id))).toBe(true);
    expect(trip.days[0]?.items[1]).toMatchObject({ bookingRef: "SECRET-BOOKING", type: "lodging" });
    expect(trip.days[0]?.items[2]?.hidden).toBe(true);
  });

  it("不接受 visibility、shareId、showCosts 這類伺服器欄位", async () => {
    const out = written(await callTool(alice, "create_trip", { ...KYOTO, visibility: "public", shareId: "x".repeat(22), showCosts: true }));
    const raw = (await db().collection("users").doc("alice").collection("trips").doc(out.tripId).get()).data();
    expect(raw).toMatchObject({ visibility: "private", shareId: null, showCosts: false });
  });

  it("驗證失敗：整批回報路徑、錯誤碼與修正提示，不寫入也不留稽核", async () => {
    const bad = {
      title: "壞資料",
      days: [
        { items: [{ type: "food", title: "x", startTime: "下午三點", from: "A" }] },
        { items: [{ type: "sight", title: "y", mapsUrl: "http://insecure.example", cost: { amount: 1.5, currency: "jpy" } }] },
      ],
    };
    const body = errors(await callTool(alice, "create_trip", bad));
    const paths = body.errors.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["days[0].items[0].startTime", "days[0].items[0].from", "days[1].items[0].mapsUrl", "days[1].items[0].cost.amount", "days[1].items[0].cost.currency"]));
    expect(body.errorCount).toBe(body.errors.length);
    expect(body.errors.find((e) => e.path === "days[0].items[0].startTime")?.hint).toContain("HH:mm");
    expect(await tripDocs("alice")).toHaveLength(0);
    expect(await activity("alice")).toEqual([]);
  });

  it("天數、項目數、必填欄位", async () => {
    expect(errors(await callTool(alice, "create_trip", { title: "x", days: [] })).errors[0]?.path).toBe("days");
    expect(errors(await callTool(alice, "create_trip", { title: "  ", days: [{}] })).errors[0]?.path).toBe("title");
    const tooMany = Array.from({ length: 61 }, () => ({}));
    expect(errors(await callTool(alice, "create_trip", { title: "x", days: tooMany })).errors[0]?.path).toBe("days");
    const day = { items: Array.from({ length: 61 }, (_, i) => ({ type: "other", title: `項目${i}` })) };
    expect(errors(await callTool(alice, "create_trip", { title: "x", days: [day] })).errors[0]?.path).toBe("days[0].items");
    expect(await tripDocs("alice")).toHaveLength(0);
  });

  it("回傳不擋寫入的提醒", async () => {
    const out = written(await callTool(alice, "create_trip", { title: "草稿", days: [{ items: [{ type: "food", title: "拉麵" }] }, {}] }));
    expect(out.warnings.map((w) => w.code)).toEqual(expect.arrayContaining(["no_start_date", "no_times", "empty_day"]));
  });

  it("寫入稽核只記欄位名稱，不記內容", async () => {
    await callTool(alice, "create_trip", { ...KYOTO, summary: "不能外流的簡介" });
    const logs = await activity("alice");
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ tool: "create_trip", clientHost: "claude.ai" });
    expect([...(logs[0]?.fields as string[])].sort()).toEqual(["days", "destination", "startDate", "summary", "title"]);
    expect(JSON.stringify(logs[0])).not.toContain("SECRET");
    expect(JSON.stringify(logs[0])).not.toContain("不能外流");
  });

  it(`每位使用者最多 ${TRIP_MAX_TRIPS} 個旅程（含垃圾桶內的）`, async () => {
    const now = Timestamp.now();
    const col = db().collection("users").doc("alice").collection("trips");
    for (let i = 0; i < TRIP_MAX_TRIPS; i++) {
      await col.doc(`seed${i}`).set({
        title: `旅程${i}`, destination: "", summary: "", startDate: null, currency: "TWD", color: "mint", showCosts: false,
        days: [{ title: "", note: "", items: [] }], visibility: "private", shareId: null, purgeAt: null, createdAt: now, updatedAt: now,
      });
    }
    expect(text(await callTool(alice, "create_trip", KYOTO))).toContain(`${TRIP_MAX_TRIPS} 個上限`);
    expect(await tripDocs("alice")).toHaveLength(TRIP_MAX_TRIPS);
    // 別人不受影響。
    expect(written(await callTool(bob, "create_trip", KYOTO)).ok).toBe(true);
  });
});

describe("list_trips 與 get_trip", () => {
  it("列表是摘要，不含項目內容；可用 query 與 limit", async () => {
    await callTool(alice, "create_trip", KYOTO);
    await callTool(alice, "create_trip", { title: "花蓮", destination: "花蓮", days: [{}] });
    const all = (await callTool(alice, "list_trips")).structuredContent as { trips: Array<Record<string, unknown>>; total: number };
    expect(all.total).toBe(2);
    expect(all.trips[0]).not.toHaveProperty("days");
    expect(JSON.stringify(all)).not.toContain("SECRET");
    const byQuery = (await callTool(alice, "list_trips", { query: "京都" })).structuredContent as { trips: Array<{ title: string }>; total: number };
    expect(byQuery.trips.map((t) => t.title)).toEqual(["京都三天兩夜"]);
    const limited = (await callTool(alice, "list_trips", { limit: 1 })).structuredContent as { trips: unknown[]; total: number };
    expect(limited).toMatchObject({ total: 2 });
    expect(limited.trips).toHaveLength(1);
  });

  it("讀取量有固定上界：資料再多也最多讀 60 筆", async () => {
    const now = Timestamp.now();
    const col = db().collection("users").doc("alice").collection("trips");
    for (let i = 0; i < 70; i++) {
      await col.doc(`bulk${i}`).set({
        title: `旅程${i}`, destination: "", summary: "", startDate: null, currency: "TWD", color: "mint", showCosts: false,
        days: [{ title: "", note: "", items: [] }], visibility: "private", shareId: null, purgeAt: null, createdAt: now, updatedAt: now,
      });
    }
    const out = (await callTool(alice, "list_trips")).structuredContent as { total: number };
    expect(out.total).toBeLessThanOrEqual(TRIP_MAX_TRIPS + 10);
  });

  it("兩個帳號互相看不到對方的旅程", async () => {
    const mine = written(await callTool(alice, "create_trip", KYOTO));
    expect(text(await callTool(bob, "get_trip", { id: mine.tripId }))).toContain("找不到");
    expect(((await callTool(bob, "list_trips")).structuredContent as { total: number }).total).toBe(0);
  });

  it("垃圾桶內的預設不列；已過期的視同不存在", async () => {
    const a = written(await callTool(alice, "create_trip", KYOTO));
    const b = written(await callTool(alice, "create_trip", { title: "過期的", days: [{}] }));
    await callTool(alice, "trash_trip", { id: a.tripId });
    await db().collection("users").doc("alice").collection("trips").doc(b.tripId).update({ purgeAt: Timestamp.fromMillis(Date.now() - 1000) });
    expect(((await callTool(alice, "list_trips")).structuredContent as { total: number }).total).toBe(0);
    const withTrash = (await callTool(alice, "list_trips", { includeTrash: true })).structuredContent as { trips: Array<{ inTrash: boolean }> };
    expect(withTrash.trips.map((t) => t.inTrash)).toEqual([true]);
    expect(text(await callTool(alice, "get_trip", { id: b.tripId }))).toContain("找不到");
    expect((await detail(alice, a.tripId)).inTrash).toBe(true);
  });
});

describe("edit_trip", () => {
  it("批次編輯：套用後整份驗證、更新 updatedAt、回傳提醒；showCosts 與分享欄位不變", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const before = await detail(alice, made.tripId);
    const first = before.days[0]?.items[0];
    const out = written(
      await callTool(alice, "edit_trip", {
        id: made.tripId,
        baseUpdatedAt: before.updatedAt,
        ops: [
          { op: "set_trip", title: "京都（改）" },
          { op: "update_item", itemId: first?.id, startTime: "14:00" },
          { op: "add_item", day: 2, item: { type: "food", title: "錦市場", startTime: "07:00" }, position: 1 },
          { op: "add_day", title: "第三天" },
          { op: "sort_day", day: 2 },
        ],
      }),
    );
    expect(out.dayCount).toBe(3);
    expect(out.updatedAt).not.toBe(before.updatedAt);
    const after = await detail(alice, made.tripId);
    expect(after.title).toBe("京都（改）");
    expect(after.days[1]?.items.map((i) => i.title)).toEqual(["錦市場", "伏見稻荷大社"]);
    expect(after).toMatchObject({ visibility: "private", showCosts: false });
    const raw = (await db().collection("users").doc("alice").collection("trips").doc(made.tripId).get()).data();
    expect(raw).toMatchObject({ shareId: null });
    const logs = await activity("alice");
    // 稽核文件的 id 是隨機的，讀回來的順序不固定，所以用 tool 名稱找。
    const edit = logs.find((log) => log.tool === "edit_trip");
    expect(edit?.fields).toEqual(["set_trip", "update_item", "add_item", "add_day", "sort_day"]);
    expect(JSON.stringify(logs)).not.toContain("錦市場");
  });

  it("baseUpdatedAt 過期就整批失敗，重新 get_trip 後可成功", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const stale = (await detail(alice, made.tripId)).updatedAt;
    written(await callTool(alice, "edit_trip", { id: made.tripId, baseUpdatedAt: stale, ops: [{ op: "set_trip", title: "第一次" }] }));
    expect(text(await callTool(alice, "edit_trip", { id: made.tripId, baseUpdatedAt: stale, ops: [{ op: "set_trip", title: "第二次" }] }))).toContain("重新 get_trip");
    expect((await detail(alice, made.tripId)).title).toBe("第一次");
    expect(text(await callTool(alice, "edit_trip", { id: made.tripId, baseUpdatedAt: "昨天", ops: [{ op: "set_trip", title: "x" }] }))).toContain("baseUpdatedAt");
  });

  it("全有或全無：任一操作有問題就整批不寫入，問題帶 ops 索引", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const before = await detail(alice, made.tripId);
    const body = errors(
      await callTool(alice, "edit_trip", {
        id: made.tripId,
        baseUpdatedAt: before.updatedAt,
        ops: [
          { op: "set_trip", title: "不該生效" },
          { op: "remove_item", itemId: "zzzzzzzz" },
          { op: "add_item", day: 9, item: { type: "food", title: "x" } },
        ],
      }),
    );
    expect(body.errors.map((e) => e.path)).toEqual(["ops[1].itemId", "ops[2].day"]);
    expect((await detail(alice, made.tripId)).title).toBe("京都三天兩夜");
    expect(await activity("alice")).toHaveLength(1);
  });

  it("套用後的最終驗證失敗（例如改類型後留下 from）也整批不寫入", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const before = await detail(alice, made.tripId);
    const body = errors(
      await callTool(alice, "edit_trip", {
        id: made.tripId,
        baseUpdatedAt: before.updatedAt,
        ops: [{ op: "update_item", itemId: before.days[0]?.items[0]?.id, type: "food" }],
      }),
    );
    expect(body.errors[0]?.path).toBe("days[0].items[0].from");
    expect((await detail(alice, made.tripId)).days[0]?.items[0]?.type).toBe("transport");
  });

  it("兩個帳號隔離；垃圾桶內的不能修改", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const { updatedAt } = await detail(alice, made.tripId);
    const op = { op: "set_trip", title: "入侵" };
    expect(text(await callTool(bob, "edit_trip", { id: made.tripId, baseUpdatedAt: updatedAt, ops: [op] }))).toContain("找不到");
    expect(text(await callTool(bob, "trash_trip", { id: made.tripId }))).toContain("找不到");
    await callTool(alice, "trash_trip", { id: made.tripId });
    const trashed = await detail(alice, made.tripId);
    expect(text(await callTool(alice, "edit_trip", { id: made.tripId, baseUpdatedAt: trashed.updatedAt, ops: [op] }))).toContain("垃圾桶");
    expect((await detail(alice, made.tripId)).title).toBe("京都三天兩夜");
  });
});

describe("trash_trip 與 restore_trip", () => {
  it("丟進垃圾桶保留 30 天，可還原；重複呼叫不改動", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    const first = (await callTool(alice, "trash_trip", { id: made.tripId })).structuredContent as { trip: { inTrash: boolean; trashExpiresAt: string } };
    expect(first.trip.inTrash).toBe(true);
    const days = (Date.parse(first.trip.trashExpiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    const again = (await callTool(alice, "trash_trip", { id: made.tripId })).structuredContent as { trip: { trashExpiresAt: string } };
    expect(again.trip.trashExpiresAt).toBe(first.trip.trashExpiresAt);
    const restored = (await callTool(alice, "restore_trip", { id: made.tripId })).structuredContent as { trip: { inTrash: boolean } };
    expect(restored.trip.inTrash).toBe(false);
  });
});

describe("速率限制", () => {
  it("每個授權每分鐘最多 30 次寫入、60 次讀取，超過就拒絕且不再碰資料庫", async () => {
    const made = written(await callTool(alice, "create_trip", KYOTO));
    for (let i = 0; i < 29; i++) expect((await callTool(alice, "trash_trip", { id: made.tripId })).isError).toBeFalsy();
    expect(text(await callTool(alice, "trash_trip", { id: made.tripId }))).toContain("操作太頻繁");
    expect(text(await callTool(alice, "create_trip", KYOTO))).toContain("操作太頻繁");
    expect((await tripDocs("alice")).length).toBe(1);
    for (let i = 0; i < 60; i++) expect((await callTool(alice, "list_trips")).isError).toBeFalsy();
    expect(text(await callTool(alice, "list_trips"))).toContain("操作太頻繁");
  });
});
