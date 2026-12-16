import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { todayTaipei } from "@/lib/date";
import {
  dueLabel,
  reorderedOrders,
  searchTodos,
  trashDaysLeft,
  trashedItems,
  visibleTodos,
  type ListFilter,
} from "@/lib/todo-view";
import type { Todo } from "@/schemas/todo";
import { dueDateSchema, todoInputSchema } from "@/schemas/todo-input";

function todo(id: string, overrides: Partial<Todo> = {}): Todo {
  return {
    id,
    title: id,
    note: "",
    dueDate: null,
    dueTime: null,
    location: "",
    repeat: null,
    reminders: [],
    order: "",
    purgeAt: null,
    listId: null,
    important: false,
    done: false,
    doneAt: null,
    createdAt: Timestamp.fromMillis(1000),
    updatedAt: Timestamp.fromMillis(1000),
    ...overrides,
  };
}

const ALL: ListFilter = { kind: "all" };
const today = "2026-12-14";

describe("todayTaipei", () => {
  it("UTC 16:00 之後已是台北的隔天", () => {
    expect(todayTaipei(new Date("2026-12-14T15:59:00Z"))).toBe("2026-12-14");
    expect(todayTaipei(new Date("2026-12-14T16:00:00Z"))).toBe("2026-12-15");
  });
});

describe("visibleTodos", () => {
  const todos = [
    todo("無日期"),
    todo("逾期", { dueDate: "2026-12-10" }),
    todo("今天", { dueDate: today }),
    todo("下週", { dueDate: "2026-12-21" }),
    todo("做完", { done: true, doneAt: Timestamp.fromMillis(5000), dueDate: today }),
    todo("更早做完", { done: true, doneAt: Timestamp.fromMillis(2000) }),
  ];

  it("今天包含逾期與今天到期，不含已完成", () => {
    expect(visibleTodos(todos, "today", ALL, today).map((t) => t.id)).toEqual(["逾期", "今天"]);
  });

  it("重要只列已標記且未完成的待辦，依日期排序", () => {
    const marked = [
      todo("甲", { important: true, dueDate: "2026-12-20" }),
      todo("乙", { important: true, dueDate: "2026-12-15" }),
      todo("丙", { important: true, done: true }),
      todo("丁"),
    ];
    expect(visibleTodos(marked, "important", ALL, today).map((t) => t.id)).toEqual(["乙", "甲"]);
  });

  it("全部是未完成，無到期日排最後", () => {
    expect(visibleTodos(todos, "all", ALL, today).map((t) => t.id)).toEqual([
      "逾期",
      "今天",
      "下週",
      "無日期",
    ]);
  });

  it("已完成依完成時間新到舊", () => {
    expect(visibleTodos(todos, "done", ALL, today).map((t) => t.id)).toEqual(["做完", "更早做完"]);
  });

  it("同一天依建立時間排序", () => {
    const same = [
      todo("後建", { dueDate: today, createdAt: Timestamp.fromMillis(2000) }),
      todo("先建", { dueDate: today, createdAt: Timestamp.fromMillis(1000) }),
    ];
    expect(visibleTodos(same, "all", ALL, today).map((t) => t.id)).toEqual(["先建", "後建"]);
  });

  it("依清單篩選", () => {
    const lists = [todo("收件", { listId: null }), todo("工作", { listId: "w" }), todo("家", { listId: "h" })];
    expect(visibleTodos(lists, "all", { kind: "inbox" }, today).map((t) => t.id)).toEqual(["收件"]);
    expect(visibleTodos(lists, "all", { kind: "list", id: "w" }, today).map((t) => t.id)).toEqual(["工作"]);
  });
});

describe("dueLabel", () => {
  it("逾期、今天、之後", () => {
    expect(dueLabel("2026-12-10", today, false)).toEqual({ text: "逾期 12/10", tone: "overdue" });
    expect(dueLabel(today, today, false)).toEqual({ text: "今天", tone: "today" });
    expect(dueLabel("2026-12-21", today, false)).toEqual({ text: "12/21", tone: "later" });
    expect(dueLabel("2026-12-10", today, true)).toEqual({ text: "12/10", tone: "later" });
  });
});

describe("同一天依時間排序", () => {
  it("有時間的由早到晚，沒時間的排在當天最後", () => {
    const result = visibleTodos(
      [
        todo("晚", { dueDate: today, dueTime: "18:30" }),
        todo("沒時間", { dueDate: today }),
        todo("早", { dueDate: today, dueTime: "09:00" }),
      ],
      "today",
      ALL,
      today,
    );
    expect(result.map((t) => t.id)).toEqual(["早", "晚", "沒時間"]);
  });
});

describe("schema", () => {
  it("到期日必須是真實日期", () => {
    expect(dueDateSchema.safeParse("2026-12-31").success).toBe(true);
    expect(dueDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(dueDateSchema.safeParse("12/31").success).toBe(false);
  });

  it("標題會去除空白，空標題不通過", () => {
    const base = { note: "", dueDate: null, dueTime: null, location: "", repeat: null, reminders: [], listId: null, important: false };
    expect(todoInputSchema.parse({ ...base, title: "  買貓砂 " }).title).toBe("買貓砂");
    expect(todoInputSchema.safeParse({ ...base, title: "   " }).success).toBe(false);
  });
});

describe("手動排序", () => {
  const list = [
    todo("新的", { dueDate: "2026-12-01", createdAt: Timestamp.fromMillis(3000) }),
    todo("B", { dueDate: "2026-12-30", order: "000002" }),
    todo("A", { dueDate: "2026-12-31", order: "000001" }),
  ];

  it("依 order，沒排過的排在最後", () => {
    expect(visibleTodos(list, "all", ALL, today, "manual").map((t) => t.id)).toEqual(["A", "B", "新的"]);
    expect(visibleTodos(list, "all", ALL, today, "date").map((t) => t.id)).toEqual(["新的", "B", "A"]);
  });

  it("只回傳順序有變的待辦", () => {
    const current = new Map([["A", "000001"], ["B", "000002"], ["C", ""]]);
    expect(reorderedOrders(["A", "B", "C"], current)).toEqual([{ id: "C", order: "000003" }]);
    expect(reorderedOrders(["B", "A", "C"], current)).toEqual([
      { id: "B", order: "000001" },
      { id: "A", order: "000002" },
      { id: "C", order: "000003" },
    ]);
  });
});

describe("垃圾桶", () => {
  const now = Date.parse("2026-12-14T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const items = [
    todo("正常"),
    todo("剛刪", { purgeAt: Timestamp.fromMillis(now + 30 * day) }),
    todo("快到期", { purgeAt: Timestamp.fromMillis(now + 2 * day - 1000) }),
    todo("已過期", { purgeAt: Timestamp.fromMillis(now - 1000) }),
  ];

  it("一般檢視不含垃圾桶，垃圾桶最近刪除的在前並隱藏已過期的", () => {
    expect(visibleTodos(items, "all", ALL, today).map((t) => t.id)).toEqual(["正常"]);
    expect(trashedItems(items, now).map((t) => t.id)).toEqual(["剛刪", "快到期"]);
  });

  it("還剩天數至少 1", () => {
    expect(trashDaysLeft(items[1] as Todo, now)).toBe(30);
    expect(trashDaysLeft(items[2] as Todo, now)).toBe(2);
    expect(trashDaysLeft(todo("x", { purgeAt: Timestamp.fromMillis(now + 1000) }), now)).toBe(1);
  });
});

describe("searchTodos", () => {
  const names = new Map([["l1", "健康"]]);
  const items = [
    todo("預約洗牙", { listId: "l1", dueDate: "2026-12-20" }),
    todo("買 ＡＢＣ 貓砂", { location: "全聯" }),
    todo("洗牙後追蹤", { done: true, doneAt: Timestamp.fromMillis(5000) }),
    todo("洗牙收據", { purgeAt: Timestamp.fromMillis(Date.now() + 1000) }),
  ];

  it("比對標題、備註、地點、分類名稱，含已完成、不含垃圾桶，已完成排後面", () => {
    expect(searchTodos(items, "洗牙", names).map((t) => t.id)).toEqual(["預約洗牙", "洗牙後追蹤"]);
    expect(searchTodos(items, "健康", names).map((t) => t.id)).toEqual(["預約洗牙"]);
    expect(searchTodos(items, "全聯", names).map((t) => t.id)).toEqual(["買 ＡＢＣ 貓砂"]);
  });

  it("全形半形與大小寫視為相同，空白關鍵字沒有結果", () => {
    expect(searchTodos(items, "abc", names)).toHaveLength(1);
    expect(searchTodos(items, "  ", names)).toHaveLength(0);
  });
});
