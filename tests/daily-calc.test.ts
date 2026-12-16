import { describe, expect, it } from "vitest";
import {
  BACKFILL_DAYS,
  STREAK_WINDOW_DAYS,
  addDays,
  checkInError,
  currentStreak,
  dayStatus,
  isDue,
  rangeStats,
  sortDailies,
  statusRange,
  streakLabel,
  weekdayOf,
  weekdaysLabel,
} from "@/lib/daily-calc";

// 2026-12-16 是週三
const TODAY = "2026-12-16";
const EVERY_DAY = { weekdays: [0, 1, 2, 3, 4, 5, 6], startDate: "2026-01-01" };
const MON_WED_FRI = { weekdays: [1, 3, 5], startDate: "2026-01-01" };

function dates(...list: string[]): Set<string> {
  return new Set(list);
}

describe("日期", () => {
  it("星期與加減天", () => {
    expect(weekdayOf(TODAY)).toBe(3);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("isDue：星期有排且不早於開始日期", () => {
    expect(isDue(MON_WED_FRI, "2026-12-16")).toBe(true);
    expect(isDue(MON_WED_FRI, "2026-12-15")).toBe(false);
    expect(isDue({ ...EVERY_DAY, startDate: "2026-12-17" }, "2026-12-16")).toBe(false);
  });
});

describe("currentStreak", () => {
  it("今天已打卡：連同前面連續的天數", () => {
    expect(currentStreak(EVERY_DAY, dates("2026-12-16", "2026-12-15", "2026-12-14"), TODAY)).toEqual({ days: 3, capped: false });
  });

  it("今天還沒打卡不算中斷", () => {
    expect(currentStreak(EVERY_DAY, dates("2026-12-15", "2026-12-14"), TODAY)).toEqual({ days: 2, capped: false });
  });

  it("過去漏打就中斷", () => {
    expect(currentStreak(EVERY_DAY, dates("2026-12-16", "2026-12-14"), TODAY)).toEqual({ days: 1, capped: false });
  });

  it("沒有排程的日子跳過，不中斷", () => {
    // 週一三五：12/16(三) 12/14(一) 12/11(五) 都打了，中間的週二、週四、週六日不算
    expect(currentStreak(MON_WED_FRI, dates("2026-12-16", "2026-12-14", "2026-12-11"), TODAY)).toEqual({ days: 3, capped: false });
  });

  it("沒有排程的日子打了卡也不算、不影響", () => {
    expect(currentStreak(MON_WED_FRI, dates("2026-12-16", "2026-12-15"), TODAY)).toEqual({ days: 1, capped: false });
  });

  it("今天沒有排程：從上一個排程日算起", () => {
    expect(currentStreak(MON_WED_FRI, dates("2026-12-14", "2026-12-11"), "2026-12-15")).toEqual({ days: 2, capped: false });
  });

  it("早於開始日期的日子不算漏打", () => {
    expect(currentStreak({ ...EVERY_DAY, startDate: "2026-12-14" }, dates("2026-12-16", "2026-12-15", "2026-12-14"), TODAY)).toEqual({
      days: 3,
      capped: false,
    });
    expect(currentStreak({ ...EVERY_DAY, startDate: "2026-12-14" }, dates("2026-12-16", "2026-12-15"), TODAY)).toEqual({
      days: 2,
      capped: false,
    });
  });

  it("開始日期在未來：沒有連續", () => {
    expect(currentStreak({ ...EVERY_DAY, startDate: "2027-01-01" }, dates(), TODAY)).toEqual({ days: 0, capped: false });
  });

  it("超過 120 天的窗口：顯示上限並標記 capped", () => {
    const all = new Set<string>();
    for (let i = 0; i < 200; i++) all.add(addDays(TODAY, -i));
    const streak = currentStreak(EVERY_DAY, all, TODAY);
    expect(streak).toEqual({ days: STREAK_WINDOW_DAYS, capped: true });
    expect(streakLabel(streak)).toBe("120+");
    expect(streakLabel({ days: 12, capped: false })).toBe("12");
  });

  it("開始日期就是窗口第一天、全部打卡：剛好 120 天，不標 capped", () => {
    const start = addDays(TODAY, -(STREAK_WINDOW_DAYS - 1));
    const all = new Set<string>();
    for (let i = 0; i < STREAK_WINDOW_DAYS; i++) all.add(addDays(TODAY, -i));
    expect(currentStreak({ ...EVERY_DAY, startDate: start }, all, TODAY)).toEqual({ days: STREAK_WINDOW_DAYS, capped: false });
  });
});

describe("dayStatus 與區間", () => {
  it("六種狀態", () => {
    const done = dates("2026-12-16", "2026-12-14");
    expect(dayStatus(MON_WED_FRI, done, "2026-12-17", TODAY)).toBe("future");
    expect(dayStatus(MON_WED_FRI, done, "2026-12-15", TODAY)).toBe("off");
    expect(dayStatus(MON_WED_FRI, done, "2026-12-14", TODAY)).toBe("done");
    expect(dayStatus(MON_WED_FRI, done, "2026-12-11", TODAY)).toBe("missed");
    expect(dayStatus(MON_WED_FRI, dates(), TODAY, TODAY)).toBe("pending");
    expect(dayStatus({ ...MON_WED_FRI, startDate: "2026-12-16" }, done, "2026-12-14", TODAY)).toBe("off");
  });

  it("statusRange 由舊到新、rangeStats 不把今天的待打卡算進去", () => {
    const range = statusRange(EVERY_DAY, dates("2026-12-15", "2026-12-13"), TODAY, 4, TODAY);
    expect(range.map((r) => r.status)).toEqual(["done", "missed", "done", "pending"]);
    expect(range.map((r) => r.date)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(rangeStats(range)).toEqual({ scheduled: 3, done: 2 });
  });
});

describe("checkInError", () => {
  it("今天與補打卡範圍內可以", () => {
    expect(checkInError(EVERY_DAY, TODAY, TODAY)).toBeNull();
    expect(checkInError(EVERY_DAY, addDays(TODAY, -BACKFILL_DAYS), TODAY)).toBeNull();
  });

  it("未來、太久以前、早於開始日期、沒有排程都不行", () => {
    expect(checkInError(EVERY_DAY, "2026-12-17", TODAY)).toContain("未來");
    expect(checkInError(EVERY_DAY, addDays(TODAY, -BACKFILL_DAYS - 1), TODAY)).toContain("補打卡");
    expect(checkInError({ ...EVERY_DAY, startDate: "2026-12-15" }, "2026-12-14", TODAY)).toContain("開始日期");
    expect(checkInError(MON_WED_FRI, "2026-12-15", TODAY)).toContain("沒有排程");
  });
});

describe("sortDailies", () => {
  it("有排序的在前，沒排過的在後，同序依建立時間", () => {
    const at = (ms: number) => ({ toMillis: () => ms });
    const items = [
      { id: "c", order: "", createdAt: at(1) },
      { id: "b", order: "000002", createdAt: at(5) },
      { id: "a", order: "000001", createdAt: at(9) },
      { id: "d", order: "", createdAt: at(0) },
    ];
    expect(sortDailies(items).map((i) => i.id)).toEqual(["a", "b", "d", "c"]);
  });
});

describe("weekdaysLabel", () => {
  it("七天是每天，其餘依週一到週日排列", () => {
    expect(weekdaysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("每天");
    expect(weekdaysLabel([5, 1, 3])).toBe("週一三五");
    expect(weekdaysLabel([0, 6])).toBe("週六日");
  });
});
