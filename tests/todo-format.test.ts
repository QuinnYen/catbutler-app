import { describe, expect, it } from "vitest";
import {
  nthWeekdayLabel,
  reminderFireAt,
  reminderSummary,
  remindersSummary,
  repeatSummary,
} from "@/lib/todo-format";
import { type Repeat, todoInputSchema } from "@/schemas/todo-input";

const baseRepeat: Repeat = {
  freq: "week",
  interval: 2,
  weekdays: [3, 1],
  monthMode: "date",
  end: { type: "count", count: 10 },
};

describe("repeatSummary", () => {
  it("不重複", () => {
    expect(repeatSummary(null, "2026-12-14")).toBe("不重複");
  });
  it("每週：星期由小到大，附結束條件", () => {
    expect(repeatSummary(baseRepeat, "2026-12-14")).toBe("每 2 週的週一、三，共 10 次");
    expect(repeatSummary(baseRepeat, "2026-12-14", false)).toBe("每 2 週的週一、三");
  });
  it("每月：可選幾號或第幾個週幾", () => {
    const monthly: Repeat = { ...baseRepeat, freq: "month", interval: 1, weekdays: [], end: { type: "never" } };
    expect(repeatSummary(monthly, "2026-12-14")).toBe("每個月的14 號，永遠");
    expect(repeatSummary({ ...monthly, monthMode: "nth" }, "2026-12-14")).toBe("每個月的第 2 個週一，永遠");
  });
  it("至某日", () => {
    const r: Repeat = { ...baseRepeat, freq: "year", interval: 1, weekdays: [], end: { type: "until", date: "2030-01-05" } };
    expect(repeatSummary(r, "2026-12-14")).toBe("每年，至 01/05");
  });
});

describe("nthWeekdayLabel", () => {
  it("12/14 是當月第 2 個週一", () => {
    expect(nthWeekdayLabel("2026-12-14")).toBe("第 2 個週一");
  });
});

describe("提醒", () => {
  it("摘要", () => {
    expect(reminderSummary({ amount: 0, unit: "minute", at: null })).toBe("準時");
    expect(reminderSummary({ amount: 15, unit: "minute", at: null })).toBe("提前 15 分鐘");
    expect(reminderSummary({ amount: 1, unit: "day", at: "20:00" })).toBe("提前 1 天，20:00");
    expect(remindersSummary([])).toBe("不提醒");
  });
  it("實際提醒時間：分鐘與小時跨日、天與週指定鐘點", () => {
    expect(reminderFireAt({ amount: 30, unit: "minute", at: null }, "2026-12-14", "00:10")).toEqual({
      date: "2026-12-13",
      time: "23:40",
    });
    expect(reminderFireAt({ amount: 2, unit: "hour", at: null }, "2026-12-14", "09:00")).toEqual({
      date: "2026-12-14",
      time: "07:00",
    });
    expect(reminderFireAt({ amount: 1, unit: "week", at: "09:00" }, "2026-12-14", null)).toEqual({
      date: "2026-12-07",
      time: "09:00",
    });
    expect(reminderFireAt({ amount: 5, unit: "minute", at: null }, "2026-12-14", null)).toBeNull();
  });
});

describe("todoInputSchema", () => {
  const base = {
    title: "買貓砂", note: "", dueDate: "2026-12-14", dueTime: null, location: "",
    repeat: null, reminders: [], listId: null, important: false,
  };
  it("基本待辦通過", () => {
    expect(todoInputSchema.safeParse(base).success).toBe(true);
  });
  it("沒有日期就不能有時間、重複或提醒", () => {
    expect(todoInputSchema.safeParse({ ...base, dueDate: null, dueTime: "09:00" }).success).toBe(false);
    expect(todoInputSchema.safeParse({ ...base, dueDate: null, repeat: baseRepeat }).success).toBe(false);
  });
  it("分鐘、小時的提醒需要待辦有時間", () => {
    const reminders = [{ amount: 15, unit: "minute", at: null }];
    expect(todoInputSchema.safeParse({ ...base, reminders }).success).toBe(false);
    expect(todoInputSchema.safeParse({ ...base, dueTime: "14:00", reminders }).success).toBe(true);
  });
  it("天的提醒必須指定鐘點，分鐘的不能指定", () => {
    expect(todoInputSchema.safeParse({ ...base, reminders: [{ amount: 1, unit: "day", at: null }] }).success).toBe(false);
    expect(
      todoInputSchema.safeParse({ ...base, dueTime: "14:00", reminders: [{ amount: 5, unit: "minute", at: "09:00" }] }).success,
    ).toBe(false);
  });
  it("每週重複至少選一天，提醒最多 5 筆", () => {
    expect(todoInputSchema.safeParse({ ...base, repeat: { ...baseRepeat, weekdays: [] } }).success).toBe(false);
    const many = Array.from({ length: 6 }, () => ({ amount: 1, unit: "day", at: "09:00" }));
    expect(todoInputSchema.safeParse({ ...base, reminders: many }).success).toBe(false);
  });
});
