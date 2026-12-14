import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { todayTaipei } from "@/lib/date";
import { dueLabel, visibleTodos, type ListFilter } from "@/lib/todo-view";
import { dueDateSchema, todoInputSchema, type Todo } from "@/schemas/todo";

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
    listId: null,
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

  it("即將是所有有到期日的未完成，由近到遠", () => {
    expect(visibleTodos(todos, "upcoming", ALL, today).map((t) => t.id)).toEqual([
      "逾期",
      "今天",
      "下週",
    ]);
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
    expect(dueLabel("2026-12-10", today)).toEqual({ text: "逾期 12/10", tone: "overdue" });
    expect(dueLabel(today, today)).toEqual({ text: "今天", tone: "today" });
    expect(dueLabel("2026-12-21", today)).toEqual({ text: "12/21", tone: "later" });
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
    const base = { note: "", dueDate: null, dueTime: null, location: "", repeat: null, reminders: [], listId: null };
    expect(todoInputSchema.parse({ ...base, title: "  買貓砂 " }).title).toBe("買貓砂");
    expect(todoInputSchema.safeParse({ ...base, title: "   " }).success).toBe(false);
  });
});
