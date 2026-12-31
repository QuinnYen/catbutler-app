import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SHARE_GRACE_DAYS } from "@/schemas/trip-input";
import { SHARE_GRACE_DAYS as PURGE_GRACE_DAYS, purgeShares } from "../scripts/purge-shares.mjs";
import { listPublicShares, newShareId, readSharedTrip, setSharing } from "@/server/shares";
import { ORIGIN, db } from "./mcp-helpers";
import { trip } from "./trip-fixtures";

const DAY = 24 * 60 * 60 * 1000;
const UID = "alice";
const TRIP_ID = "t1";

async function seedTrip(id = TRIP_ID, extra: Record<string, unknown> = {}): Promise<void> {
  const now = Timestamp.fromMillis(Date.now());
  await db().collection("users").doc(UID).collection("trips").doc(id).set({
    ...trip(),
    visibility: "private",
    shareId: null,
    purgeAt: null,
    createdAt: now,
    updatedAt: now,
    ...extra,
  });
}

async function tripDoc(id = TRIP_ID) {
  return (await db().collection("users").doc(UID).collection("trips").doc(id).get()).data();
}

async function shareDoc(shareId: string) {
  return db().collection("shares").doc(shareId).get();
}

async function clearAll(): Promise<void> {
  for (const ref of [db().collection("shares"), db().collection("users").doc(UID).collection("trips")]) {
    const snap = await ref.get();
    await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
  }
}

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
});

beforeEach(async () => {
  await clearAll();
  await db().collection("users").doc(UID).set({ handle: "tripper" });
  await seedTrip();
});

describe("setSharing", () => {
  it("連結分享會建立連結並同步旅程與 shares", async () => {
    const state = await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const doc = await tripDoc();
    expect(doc?.visibility).toBe("unlisted");
    expect(doc?.shareId).toHaveLength(22);
    expect(state.shareUrl).toBe(`${ORIGIN}/t/${doc?.shareId}`);
    const share = (await shareDoc(doc?.shareId as string)).data();
    expect(share).toMatchObject({ uid: UID, tripId: TRIP_ID, visibility: "unlisted", closedAt: null });
  });

  it("不改旅程的 updatedAt（不讓 edit_trip 的 baseUpdatedAt 失效）", async () => {
    const before = (await tripDoc())?.updatedAt;
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    expect((await tripDoc())?.updatedAt.toMillis()).toBe(before.toMillis());
  });

  it("關閉後連結保留，7 天內重新開啟是同一條連結", async () => {
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const id = (await tripDoc())?.shareId as string;
    const closed = await setSharing(UID, TRIP_ID, { visibility: "private" }, null);
    expect(closed.shareUrl).toBeNull();
    expect(closed.keptUntil).not.toBeNull();
    expect((await shareDoc(id)).get("closedAt")).not.toBeNull();
    expect(await readSharedTrip(id)).toBeNull();
    await setSharing(UID, TRIP_ID, { visibility: "public" }, null);
    expect((await tripDoc())?.shareId).toBe(id);
    expect((await shareDoc(id)).get("closedAt")).toBeNull();
    expect((await readSharedTrip(id))?.visibility).toBe("public");
  });

  it("關閉超過 7 天（排程尚未刪除）再開啟會換新連結並刪掉舊的", async () => {
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const old = (await tripDoc())?.shareId as string;
    await setSharing(UID, TRIP_ID, { visibility: "private" }, null);
    await db().collection("shares").doc(old).update({ closedAt: Timestamp.fromMillis(Date.now() - (SHARE_GRACE_DAYS + 1) * DAY) });
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const next = (await tripDoc())?.shareId as string;
    expect(next).not.toBe(old);
    expect((await shareDoc(old)).exists).toBe(false);
    expect((await shareDoc(next)).exists).toBe(true);
  });

  it("重新產生連結：舊的立刻刪除", async () => {
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const old = (await tripDoc())?.shareId as string;
    await setSharing(UID, TRIP_ID, { regenerate: true }, null);
    const next = (await tripDoc())?.shareId as string;
    expect(next).not.toBe(old);
    expect((await shareDoc(old)).exists).toBe(false);
    expect(await readSharedTrip(old)).toBeNull();
    expect((await readSharedTrip(next))?.visibility).toBe("unlisted");
  });

  it("showCosts 只在公開輸出裡生效", async () => {
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    const id = (await tripDoc())?.shareId as string;
    expect(JSON.stringify((await readSharedTrip(id))?.trip)).not.toContain("24000");
    await setSharing(UID, TRIP_ID, { showCosts: true }, null);
    expect(JSON.stringify((await readSharedTrip(id))?.trip)).toContain("24000");
  });

  it("垃圾桶內的旅程不能設定分享", async () => {
    await seedTrip("trashed", { purgeAt: Timestamp.fromMillis(Date.now() + DAY) });
    await expect(setSharing(UID, "trashed", { visibility: "unlisted" }, null)).rejects.toThrow("垃圾桶");
  });

  it("別人的旅程找不到", async () => {
    await expect(setSharing("bob", TRIP_ID, { visibility: "unlisted" }, null)).rejects.toThrow("找不到");
  });
});

describe("readSharedTrip", () => {
  async function share(visibility: "unlisted" | "public" = "public"): Promise<string> {
    await setSharing(UID, TRIP_ID, { visibility }, null);
    return (await tripDoc())?.shareId as string;
  }

  it("公開輸出不含任何祕密欄位、uid 與伺服器欄位", async () => {
    const id = await share();
    const shared = await readSharedTrip(id);
    const text = JSON.stringify(shared);
    for (const secret of ["SECRET-BOOKING", "SECRET-ADDRESS", "SECRET-HIDDEN", "私下碰面", "24000", UID, "purgeAt", "shareId", "bookingRef"]) {
      expect(text, secret).not.toContain(secret);
    }
    expect(shared?.trip.ownerHandle).toBe("tripper");
    expect(shared?.trip.title).toBe("京都三天兩夜");
  });

  it("格式不對的連結不碰資料庫就回傳 null", async () => {
    for (const bad of ["", "short", "x".repeat(21), "x".repeat(23), `${"x".repeat(21)}/`, "../".repeat(8)]) {
      expect(await readSharedTrip(bad)).toBeNull();
    }
    expect(await readSharedTrip(newShareId())).toBeNull();
  });

  it("旅程進垃圾桶或永久刪除後是虛空，還原後恢復", async () => {
    const id = await share();
    const ref = db().collection("users").doc(UID).collection("trips").doc(TRIP_ID);
    await ref.update({ purgeAt: Timestamp.fromMillis(Date.now() + DAY) });
    expect(await readSharedTrip(id)).toBeNull();
    await ref.update({ purgeAt: null });
    expect(await readSharedTrip(id)).not.toBeNull();
    await ref.delete();
    expect(await readSharedTrip(id)).toBeNull();
  });

  it("旅程的 shareId 與連結對不上時不顯示", async () => {
    const id = await share();
    await db().collection("users").doc(UID).collection("trips").doc(TRIP_ID).update({ shareId: newShareId() });
    expect(await readSharedTrip(id)).toBeNull();
  });
});

describe("sitemap", () => {
  it("只列公開的，不列連結分享與已關閉的", async () => {
    await seedTrip("a");
    await seedTrip("b");
    await seedTrip("c");
    await setSharing(UID, "a", { visibility: "public" }, null);
    await setSharing(UID, "b", { visibility: "unlisted" }, null);
    await setSharing(UID, "c", { visibility: "public" }, null);
    await setSharing(UID, "c", { visibility: "private" }, null);
    const listed = await listPublicShares();
    expect(listed.map((entry) => entry.shareId)).toEqual([(await tripDoc("a"))?.shareId]);
  });
});

describe("purgeShares", () => {
  it("寬限期常數與排程一致", () => {
    expect(PURGE_GRACE_DAYS).toBe(SHARE_GRACE_DAYS);
  });

  it("刪除關閉超過 7 天與孤立的連結，保留其他並清掉旅程上的 shareId", async () => {
    await seedTrip("keep");
    await seedTrip("old");
    await seedTrip("orphan");
    await setSharing(UID, "keep", { visibility: "unlisted" }, null);
    await setSharing(UID, "old", { visibility: "unlisted" }, null);
    await setSharing(UID, "orphan", { visibility: "unlisted" }, null);
    await setSharing(UID, "old", { visibility: "private" }, null);
    const oldId = (await tripDoc("old"))?.shareId as string;
    const keepId = (await tripDoc("keep"))?.shareId as string;
    const orphanId = (await tripDoc("orphan"))?.shareId as string;
    await db().collection("shares").doc(oldId).update({ closedAt: Timestamp.fromMillis(Date.now() - 8 * DAY) });
    await db().collection("users").doc(UID).collection("trips").doc("orphan").delete();

    expect(await purgeShares(db(), Date.now())).toEqual({ deleted: 2, scanned: 3 });
    expect((await shareDoc(oldId)).exists).toBe(false);
    expect((await shareDoc(orphanId)).exists).toBe(false);
    expect((await shareDoc(keepId)).exists).toBe(true);
    expect((await tripDoc("old"))?.shareId).toBeNull();
  });

  it("關閉未滿 7 天的保留", async () => {
    await setSharing(UID, TRIP_ID, { visibility: "unlisted" }, null);
    await setSharing(UID, TRIP_ID, { visibility: "private" }, null);
    expect((await purgeShares(db(), Date.now() + 6 * DAY)).deleted).toBe(0);
    expect((await purgeShares(db(), Date.now() + 8 * DAY)).deleted).toBe(1);
  });
});
