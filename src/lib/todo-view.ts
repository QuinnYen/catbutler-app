import type { Todo } from "@/schemas/todo";

/** 排序方式：依日期（預設），或依使用者拖曳出來的順序。 */
export type SortMode = "date" | "manual";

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
function compareTodos(view: TodoViewKey, sort: SortMode = "date"): (a: Todo, b: Todo) => number {
  if (view !== "done" && sort === "manual") return compareManual;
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

/** 手動排序：依 order；沒排過的（空字串）排在後面，再依建立時間。 */
function compareManual(a: Todo, b: Todo): number {
  if (a.order !== b.order) {
    if (a.order === "") return 1;
    if (b.order === "") return -1;
    return a.order < b.order ? -1 : 1;
  }
  return a.createdAt.toMillis() - b.createdAt.toMillis();
}

export function isTrashed(todo: Todo): boolean {
  return todo.purgeAt !== null;
}

export function visibleTodos(
  todos: readonly Todo[],
  view: TodoViewKey,
  filter: ListFilter,
  today: string,
  sort: SortMode = "date",
): Todo[] {
  return todos
    .filter((todo) => !isTrashed(todo) && matchesList(todo, filter) && matchesView(todo, view, today))
    .sort(compareTodos(view, sort));
}

/** 手動排序用：依拖曳後的 id 順序，回傳順序字串有變的待辦。 */
export function reorderedOrders(
  orderedIds: readonly string[],
  current: ReadonlyMap<string, string>,
): Array<{ id: string; order: string }> {
  const changed: Array<{ id: string; order: string }> = [];
  orderedIds.forEach((id, index) => {
    const order = String(index + 1).padStart(6, "0");
    if (current.get(id) !== order) changed.push({ id, order });
  });
  return changed;
}

/** 全形半形、大小寫視為相同。 */
function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase();
}

/** 搜尋：標題、備註、地點、分類名稱；含已完成，不含垃圾桶。未完成在前（依日期），已完成在後。 */
export function searchTodos(
  todos: readonly Todo[],
  queryText: string,
  listNames: ReadonlyMap<string, string>,
): Todo[] {
  const needle = normalize(queryText.trim());
  if (needle === "") return [];
  const byDate = compareTodos("all");
  return todos
    .filter((todo) => {
      if (isTrashed(todo)) return false;
      const listName = todo.listId ? (listNames.get(todo.listId) ?? "") : "";
      return normalize(`${todo.title}\n${todo.note}\n${todo.location}\n${listName}`).includes(needle);
    })
    .sort((a, b) => Number(a.done) - Number(b.done) || byDate(a, b));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 垃圾桶內容（最近刪除的在前）。TTL 最多晚一天才真正刪除，已過期的先隱藏。 */
export function trashedTodos(todos: readonly Todo[], nowMs: number): Todo[] {
  return todos
    .filter((todo) => todo.purgeAt !== null && todo.purgeAt.toMillis() > nowMs)
    .sort((a, b) => (b.purgeAt?.toMillis() ?? 0) - (a.purgeAt?.toMillis() ?? 0));
}

/** 垃圾桶項目還剩幾天（至少 1）。 */
export function trashDaysLeft(todo: Todo, nowMs: number): number {
  return Math.max(1, Math.ceil(((todo.purgeAt?.toMillis() ?? nowMs) - nowMs) / DAY_MS));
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
