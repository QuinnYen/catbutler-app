import { describe, expect, it } from "vitest";
import {
  addDay,
  addItem,
  dayDateLabel,
  findItem,
  itemCount,
  moveItem,
  newItemId,
  removeDay,
  removeItem,
  reorderDayItems,
  replaceItem,
  setDayText,
  tripDateRange,
} from "@/lib/trip-edit";
import { itemIdSchema } from "@/schemas/trip-input";
import { item, trip } from "./trip-fixtures";

const ids = (days: ReturnType<typeof trip>["days"], d: number) => days[d]?.items.map((i) => i.id) ?? [];

describe("trip-edit", () => {
  it("newItemId 產生合格的 id", () => {
    expect(itemIdSchema.safeParse(newItemId()).success).toBe(true);
  });

  it("加入、取代、移除項目，不改動輸入", () => {
    const { days } = trip();
    const before = JSON.stringify(days);
    const added = addItem(days, 1, item({ id: "ccccccc1", title: "清水寺" }), 0);
    expect(ids(added, 1)).toEqual(["ccccccc1", "bbbbbbb1"]);
    const replaced = replaceItem(added, item({ id: "bbbbbbb1", title: "改名" }));
    expect(findItem(replaced, "bbbbbbb1")?.item.title).toBe("改名");
    expect(ids(replaced, 1)).toEqual(["ccccccc1", "bbbbbbb1"]);
    expect(itemCount(removeItem(replaced, "ccccccc1"))).toBe(itemCount(days));
    expect(JSON.stringify(days)).toBe(before);
  });

  it("搬到別天的指定位置", () => {
    const { days } = trip();
    const moved = moveItem(days, "aaaaaaa2", 1, 0);
    expect(ids(moved, 0)).toEqual(["aaaaaaa1", "aaaaaaa3"]);
    expect(ids(moved, 1)).toEqual(["aaaaaaa2", "bbbbbbb1"]);
    expect(ids(moveItem(days, "aaaaaaa2", 9), 0)).toEqual(ids(days, 0));
    expect(ids(moveItem(days, "nope", 1), 1)).toEqual(["bbbbbbb1"]);
  });

  it("依順序重排；id 對不上就維持原狀", () => {
    const { days } = trip();
    expect(ids(reorderDayItems(days, 0, ["aaaaaaa3", "aaaaaaa1", "aaaaaaa2"]), 0)).toEqual(["aaaaaaa3", "aaaaaaa1", "aaaaaaa2"]);
    expect(ids(reorderDayItems(days, 0, ["aaaaaaa3"]), 0)).toEqual(ids(days, 0));
  });

  it("新增、刪除一天與改當天文字", () => {
    const { days } = trip();
    expect(addDay(days)).toHaveLength(3);
    expect(addDay(days, 0)[0]?.items).toEqual([]);
    expect(removeDay(days, 0)).toHaveLength(1);
    expect(setDayText(days, 1, { title: "伏見", note: "早起" })[1]).toMatchObject({ title: "伏見", note: "早起" });
  });

  it("日期標示", () => {
    expect(dayDateLabel("2027-03-14", 0)).toBe("3/14 週日");
    expect(dayDateLabel("2027-03-14", 2)).toBe("3/16 週二");
    expect(dayDateLabel(null, 0)).toBe("");
    expect(tripDateRange("2027-03-14", 3)).toBe("2027/3/14 – 3/16");
    expect(tripDateRange("2027-12-30", 4)).toBe("2027/12/30 – 2028/1/2");
    expect(tripDateRange("2027-03-14", 1)).toBe("2027/3/14");
    expect(tripDateRange(null, 3)).toBe("");
  });
});
