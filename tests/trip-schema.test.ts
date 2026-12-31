import { describe, expect, it } from "vitest";
import {
  ITEM_NOTE_MAX,
  TRIP_MAX_DAYS,
  TRIP_MAX_ITEMS,
  TRIP_MAX_ITEMS_PER_DAY,
  tripInputSchema,
  tripItemSchema,
} from "@/schemas/trip-input";
import { item, trip } from "./trip-fixtures";

function firstIssue(result: { success: boolean; error?: { issues: Array<{ message: string }> } }): string {
  return result.error?.issues[0]?.message ?? "";
}

describe("tripItemSchema", () => {
  it("接受完整的項目", () => {
    expect(tripItemSchema.safeParse(item({ startTime: "09:00", endTime: "10:30", mapsUrl: "https://maps.app.goo.gl/x" })).success).toBe(true);
  });

  it("名稱必填、時間格式、id 格式", () => {
    expect(tripItemSchema.safeParse(item({ title: "  " })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ startTime: "9:00" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ startTime: "24:00" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ id: "ABC" })).success).toBe(false);
  });

  it("只有開始時間才能有結束時間；跨午夜只要格式正確就接受", () => {
    expect(firstIssue(tripItemSchema.safeParse(item({ endTime: "10:00" })))).toBe("請先填開始時間");
    expect(tripItemSchema.safeParse(item({ startTime: "22:00", endTime: "01:00" })).success).toBe(true);
  });

  it("from、to 只限交通，nights 只限住宿", () => {
    expect(tripItemSchema.safeParse(item({ type: "food", from: "A" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ type: "transport", from: "A", to: "B" })).success).toBe(true);
    expect(tripItemSchema.safeParse(item({ type: "sight", nights: 2 })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ type: "lodging", nights: 2 })).success).toBe(true);
    expect(tripItemSchema.safeParse(item({ type: "lodging", nights: 0 })).success).toBe(false);
  });

  it("網址只收 https", () => {
    expect(tripItemSchema.safeParse(item({ mapsUrl: "http://example.com" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ url: "javascript:alert(1)" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ url: "not a url" })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ url: "https://example.com/a" })).success).toBe(true);
  });

  it("費用為非負整數、幣別為 3 碼大寫", () => {
    expect(tripItemSchema.safeParse(item({ cost: { amount: 1.5, currency: "JPY" } })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ cost: { amount: -1, currency: "JPY" } })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ cost: { amount: 100, currency: "jpy" } })).success).toBe(false);
    expect(tripItemSchema.safeParse(item({ cost: { amount: 0, currency: "JPY" } })).success).toBe(true);
  });

  it("備註有長度上限", () => {
    expect(tripItemSchema.safeParse(item({ note: "x".repeat(ITEM_NOTE_MAX + 1) })).success).toBe(false);
  });
});

describe("tripInputSchema", () => {
  it("接受完整的旅程，日期可以未定", () => {
    expect(tripInputSchema.safeParse(trip()).success).toBe(true);
    expect(tripInputSchema.safeParse(trip({ startDate: null })).success).toBe(true);
  });

  it("日期必須存在", () => {
    expect(tripInputSchema.safeParse(trip({ startDate: "2027-02-30" })).success).toBe(false);
  });

  it("至少一天、最多 60 天", () => {
    expect(tripInputSchema.safeParse(trip({ days: [] })).success).toBe(false);
    const days = Array.from({ length: TRIP_MAX_DAYS + 1 }, () => ({ title: "", note: "", items: [] }));
    expect(tripInputSchema.safeParse(trip({ days })).success).toBe(false);
  });

  it("項目 id 不可重複", () => {
    const dup = trip({ days: [{ title: "", note: "", items: [item({ id: "aaaaaaa1" }), item({ id: "aaaaaaa1" })] }] });
    expect(tripInputSchema.safeParse(dup).success).toBe(false);
  });

  it("每天與整個旅程的項目數有上限", () => {
    const make = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => item({ id: `${prefix}${String(i).padStart(4, "0")}` }));
    const tooMany = trip({ days: [{ title: "", note: "", items: make(TRIP_MAX_ITEMS_PER_DAY + 1, "a") }] });
    expect(tripInputSchema.safeParse(tooMany).success).toBe(false);
    const perDay = TRIP_MAX_ITEMS_PER_DAY;
    const days = Array.from({ length: Math.ceil((TRIP_MAX_ITEMS + 1) / perDay) }, (_, d) => ({
      title: "",
      note: "",
      items: make(d === 5 ? 1 : perDay, String.fromCharCode(98 + d)),
    }));
    expect(days.reduce((n, d) => n + d.items.length, 0)).toBeGreaterThan(TRIP_MAX_ITEMS);
    expect(tripInputSchema.safeParse(trip({ days })).success).toBe(false);
  });
});
