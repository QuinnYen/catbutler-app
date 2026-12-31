import { Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TRIP_MAX_TRIPS } from "@/schemas/trip-input";
import { setSharing } from "@/server/shares";
import { copySharedTrip } from "@/server/trip-copy";
import { ORIGIN, db } from "./mcp-helpers";
import { trip } from "./trip-fixtures";

const OWNER = "owner";
const VISITOR = "visitor";

function trips(uid: string) {
  return db().collection("users").doc(uid).collection("trips");
}

async function clear(uid: string): Promise<void> {
  const snap = await trips(uid).get();
  await Promise.all(snap.docs.map((doc) => doc.ref.delete()));
}

async function seedShared(showCosts: boolean): Promise<string> {
  const now = Timestamp.now();
  await trips(OWNER).doc("src").set({ ...trip({ showCosts }), visibility: "private", shareId: null, purgeAt: null, createdAt: now, updatedAt: now });
  await setSharing(OWNER, "src", { visibility: "unlisted" }, null);
  return (await trips(OWNER).doc("src").get()).get("shareId");
}

beforeAll(() => {
  process.env.APP_ORIGIN = ORIGIN;
});

beforeEach(async () => {
  await db().collection("shares").get().then((snap) => Promise.all(snap.docs.map((doc) => doc.ref.delete())));
  await clear(OWNER);
  await clear(VISITOR);
  await db().collection("users").doc(OWNER).set({ handle: "tripper" });
});

describe("copySharedTrip", () => {
  it("複製成訪客自己的私人旅程，不帶任何祕密與分享設定", async () => {
    const shareId = await seedShared(false);
    const id = await copySharedTrip(VISITOR, shareId);
    const copy = (await trips(VISITOR).doc(id).get()).data();
    expect(copy).toMatchObject({ title: "京都三天兩夜", visibility: "private", shareId: null, showCosts: false, purgeAt: null });
    const text = JSON.stringify(copy);
    for (const secret of ["SECRET-BOOKING", "SECRET-ADDRESS", "SECRET-HIDDEN", "私下碰面", "24000"]) expect(text, secret).not.toContain(secret);
    expect(text).not.toContain(OWNER);
  });

  it("費用有公開才會帶過去，項目 id 重新產生", async () => {
    const shareId = await seedShared(true);
    const id = await copySharedTrip(VISITOR, shareId);
    const copy = (await trips(VISITOR).doc(id).get()).data();
    expect(JSON.stringify(copy)).toContain("24000");
    const ids: string[] = copy?.days.flatMap((day: { items: Array<{ id: string }> }) => day.items.map((item) => item.id));
    expect(ids.some((itemId) => ["aaaaaaa1", "aaaaaaa2", "bbbbbbb1"].includes(itemId))).toBe(false);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("連結失效時不能複製", async () => {
    const shareId = await seedShared(false);
    await setSharing(OWNER, "src", { visibility: "private" }, null);
    await expect(copySharedTrip(VISITOR, shareId)).rejects.toThrow("虛空");
    await expect(copySharedTrip(VISITOR, "bad")).rejects.toThrow("虛空");
  });

  it("達到旅程上限就拒絕", async () => {
    const shareId = await seedShared(false);
    const now = Timestamp.now();
    for (let i = 0; i < TRIP_MAX_TRIPS; i++) {
      await trips(VISITOR).doc(`t${i}`).set({ ...trip(), visibility: "private", shareId: null, purgeAt: null, createdAt: now, updatedAt: now });
    }
    await expect(copySharedTrip(VISITOR, shareId)).rejects.toThrow("上限");
    expect((await trips(VISITOR).get()).size).toBe(TRIP_MAX_TRIPS);
  });
});
