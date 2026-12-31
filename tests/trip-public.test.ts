import { describe, expect, it } from "vitest";
import { costTotals, toPublicTrip } from "@/lib/trip-public";
import { trip } from "./trip-fixtures";

describe("toPublicTrip", () => {
  const json = (showCosts: boolean) => JSON.stringify(toPublicTrip(trip({ showCosts }), "quinn"));

  it("不含訂位代號、住宿地址、hidden 項目", () => {
    for (const showCosts of [false, true]) {
      const out = json(showCosts);
      expect(out).not.toContain("SECRET-BOOKING");
      expect(out).not.toContain("SECRET-ADDRESS");
      expect(out).not.toContain("SECRET-HIDDEN");
      expect(out).not.toContain("私下碰面");
    }
  });

  it("非住宿的地址照常公開；項目 id 與 hidden 欄位不外流", () => {
    const out = json(false);
    expect(out).toContain("伏見區");
    expect(out).not.toContain("aaaaaaa");
    expect(out).not.toContain("bookingRef");
    expect(out).not.toContain("hidden");
  });

  it("費用只在 showCosts 開啟時出現", () => {
    expect(json(false)).not.toContain("24000");
    expect(json(true)).toContain("24000");
  });

  it("輸出沒有 uid、visibility、shareId 等伺服器欄位", () => {
    const out = JSON.stringify(
      toPublicTrip({ ...trip(), uid: "u1", visibility: "public", shareId: "x", purgeAt: null } as ReturnType<typeof trip>, "quinn"),
    );
    for (const key of ["uid", "visibility", "shareId", "purgeAt"]) expect(out).not.toContain(`"${key}"`);
  });

  it("各幣別分別加總，hidden 項目不算", () => {
    const base = trip({ showCosts: true });
    const hiddenCost = base.days.map((d) => ({
      ...d,
      items: d.items.map((i) => (i.hidden ? { ...i, cost: { amount: 999, currency: "USD" } } : i)),
    }));
    expect(costTotals(toPublicTrip({ ...base, days: hiddenCost }, "quinn"))).toEqual([{ currency: "JPY", amount: 24400 }]);
    expect(costTotals(toPublicTrip(trip({ showCosts: false }), "quinn"))).toEqual([]);
  });
});
