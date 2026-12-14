import type { Todo } from "@/schemas/todo";

export type TodoViewKey = "today" | "upcoming" | "all" | "done";

export const TODO_VIEWS: ReadonlyArray<{ key: TodoViewKey; label: string }> = [
  { key: "today", label: "今天" },
  { key: "upcoming", label: "即將" },
  { key: "all", label: "全部" },
  { key: "done", label: "已完成" },
];

/** 清單篩選：全部清單、只看收件匣、或指定清單。 */
export type ListFilter =
  | { kind: "all" }
  | { kind: "inbox" }
  | { kind: "list"; id: string };

function matchesList(todo: Todo, filter: ListFilter): boolean {
  switch (filter.kind) {
    case "all":
      return true;
    case "inbox":
      return todo.listId === null;
    case "list":
      return todo.listId === filter.id;
  }
}

function matchesView(todo: Todo, view: TodoViewKey, today: string): boolean {
  switch (view) {
    case "today":
      return !todo.done && todo.dueDate !== null && todo.dueDate <= today;
    case "upcoming":
      return !todo.done && todo.dueDate !== null;
    case "all":
      return !todo.done;
    case "done":
      return todo.done;
  }
}

/** 未完成：到期日由近到遠（無到期日排後），同日依時間（無時間排後），再依建立時間；已完成：完成時間新到舊。 */
function compareTodos(view: TodoViewKey): (a: Todo, b: Todo) => number {
  if (view === "done") {
    return (a, b) => (b.doneAt?.toMillis() ?? 0) - (a.doneAt?.toMillis() ?? 0);
  }
  return (a, b) => {
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    if (a.dueTime !== b.dueTime) {
      if (a.dueTime === null) return 1;
      if (b.dueTime === null) return -1;
      return a.dueTime < b.dueTime ? -1 : 1;
    }
    return a.createdAt.toMillis() - b.createdAt.toMillis();
  };
}

export function visibleTodos(
  todos: readonly Todo[],
  view: TodoViewKey,
  filter: ListFilter,
  today: string,
): Todo[] {
  return todos
    .filter((todo) => matchesList(todo, filter) && matchesView(todo, view, today))
    .sort(compareTodos(view));
}

export type DueTone = "overdue" | "today" | "later";

export interface DueLabel {
  text: string;
  tone: DueTone;
}

export function dueLabel(dueDate: string, today: string): DueLabel {
  if (dueDate < today) return { text: `逾期 ${dueDate.slice(5).replace("-", "/")}`, tone: "overdue" };
  if (dueDate === today) return { text: "今天", tone: "today" };
  return { text: dueDate.slice(5).replace("-", "/"), tone: "later" };
}
