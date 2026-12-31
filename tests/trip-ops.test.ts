import { describe, expect, it } from "vitest";
import { sortDayByTime } from "@/lib/trip-edit";
import { applyTripOps } from "@/lib/trip-ops";
import { tripWarnings } from "@/lib/trip-warnings";
import { tripInputSchema, type TripInput } from "@/schemas/trip-input";
import { item, trip } from "./trip-fixtures";

const titles = (t: TripInput, d: number) => t.days[d]?.items.map((i) => i.title) ?? [];

describe("applyTripOps", () => {
  it("依序套用，day 與 position 以 1 起算", () => {
    const { trip: out, issues } = applyTripOps(trip(), [
      { op: "set_trip", title: "大阪", startDate: null },
      { op: "add_day", title: "第三天" },
      { op: "add_item", day: 3, item: { type: "food", title: "章魚燒" } },
      { op: "add_item", day: 3, item: { type: "sight", title: "大阪城" }, position: 1 },
      { op: "update_item", itemId: "bbbbbbb1", title: "改名", note: "早起" },
      { op: "move_item", itemId: "aaaaaaa2", day: 3, position: 2 },
      { op: "remove_item", itemId: "aaaaaaa3" },
    ]);
    expect(issues).toEqual([]);
    expect(out).toMatchObject({ title: "大阪", startDate: null });
    expect(titles(out, 2)).toEqual(["大阪城", "京都駅前飯店", "章魚燒"]);
    expect(titles(out, 1)).toEqual(["改名"]);
    expect(titles(out, 0)).toEqual(["HARUKA 到京都"]);
    expect(tripInputSchema.safeParse(out).success).toBe(true);
  });

  it("新增的項目由伺服器產生 id，輸入裡的多餘欄位不會混進來", () => {
    const { trip: out } = applyTripOps(trip(), [
      { op: "add_item", day: 1, item: { type: "food", title: "拉麵", id: "hacked01", hidden: false } as never },
    ]);
    const added = out.days[0]?.items.at(-1);
    expect(added?.title).toBe("拉麵");
    expect(added?.id).not.toBe("hacked01");
    expect(added?.id).toMatch(/^[a-z0-9]{8}$/);
  });

  it("update_item 的 null 與空字串代表清除，沒傳的維持原樣", () => {
    const base = trip();
    const { trip: out } = applyTripOps(base, [{ op: "update_item", itemId: "aaaaaaa1", startTime: null, note: "" }]);
    const changed = out.days[0]?.items[0];
    expect(changed).toMatchObject({ startTime: null, note: "", title: "HARUKA 到京都", from: "關西機場" });
  });

  it("失敗的操作不生效，其餘照常套用，所有問題一起回報", () => {
    const { trip: out, issues } = applyTripOps(trip(), [
      { op: "remove_item", itemId: "zzzzzzzz" },
      { op: "add_item", day: 9, item: { type: "food", title: "x" } },
      { op: "add_item", day: 1, item: { type: "food", title: "ok" }, position: 99 },
      { op: "set_day", day: 1, title: "有效" },
      { op: "move_item", itemId: "aaaaaaa1", day: 2, position: 5 },
    ]);
    expect(issues.map((i) => [i.path, i.code])).toEqual([
      ["ops[0].itemId", "item_not_found"],
      ["ops[1].day", "day_out_of_range"],
      ["ops[2].position", "position_out_of_range"],
      ["ops[4].position", "position_out_of_range"],
    ]);
    expect(out.days[0]?.title).toBe("有效");
    expect(titles(out, 0)).toEqual(titles(trip(), 0));
  });

  it("刪除有項目的一天要明確確認；至少保留一天", () => {
    const need = applyTripOps(trip(), [{ op: "remove_day", day: 1 }]);
    expect(need.issues[0]).toMatchObject({ path: "ops[0].confirmRemoveItems", code: "confirm_required" });
    expect(need.trip.days).toHaveLength(2);
    const done = applyTripOps(trip(), [{ op: "remove_day", day: 1, confirmRemoveItems: true }]);
    expect(done.issues).toEqual([]);
    expect(done.trip.days).toHaveLength(1);
    const last = applyTripOps(done.trip, [{ op: "remove_day", day: 1, confirmRemoveItems: true }]);
    expect(last.issues[0]?.code).toBe("last_day");
  });

  it("前面的操作移除項目後，後面再引用它會回報找不到", () => {
    const { issues } = applyTripOps(trip(), [
      { op: "remove_item", itemId: "aaaaaaa1" },
      { op: "update_item", itemId: "aaaaaaa1", title: "x" },
    ]);
    expect(issues.map((i) => i.path)).toEqual(["ops[1].itemId"]);
  });

  it("sort_day 依開始時間排序，沒有時間的項目跟著前一個有時間的項目", () => {
    const days = [
      {
        title: "",
        note: "",
        items: [
          item({ id: "n0000001", title: "最前面沒時間" }),
          item({ id: "t0000001", title: "晚餐", startTime: "18:00" }),
          item({ id: "n0000002", title: "晚餐後散步" }),
          item({ id: "t0000002", title: "早餐", startTime: "08:00" }),
          item({ id: "t0000003", title: "午餐", startTime: "12:00" }),
        ],
      },
    ];
    expect(sortDayByTime(days, 0)[0]?.items.map((i) => i.title)).toEqual(["最前面沒時間", "早餐", "午餐", "晚餐", "晚餐後散步"]);
  });
});

describe("tripWarnings", () => {
  it("合法但可疑的資料給提醒", () => {
    const t = trip({
      startDate: null,
      days: [
        {
          title: "",
          note: "",
          items: [
            item({ id: "w0000001", title: "晚", startTime: "18:00" }),
            item({ id: "w0000002", title: "早", startTime: "08:00", endTime: "07:00" }),
            item({ id: "w0000003", type: "lodging", title: "飯店", cost: { amount: 100, currency: "USD" } }),
            item({ id: "w0000004", title: "早" }),
          ],
        },
        { title: "", note: "", items: [] },
      ],
    });
    const codes = tripWarnings(t).map((w) => `${w.path}:${w.code}`);
    expect(codes).toEqual(
      expect.arrayContaining([
        "trip:no_start_date",
        "days[0].items[1]:end_before_start",
        "days[0].items[2]:lodging_without_nights",
        "days[0].items[3]:duplicate_title",
        "days[0]:time_order",
        "days[1]:empty_day",
        "trip:mixed_currency",
      ]),
    );
  });

  it("乾淨的旅程沒有提醒", () => {
    const t = trip({
      days: [{ title: "", note: "", items: [item({ id: "c0000001", startTime: "09:00" }), item({ id: "c0000002", title: "午餐", startTime: "12:00" })] }],
    });
    expect(tripWarnings(t)).toEqual([]);
  });
});
