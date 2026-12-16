/** 瀏覽器端與 Admin SDK 的 Timestamp 是不同類別，這裡只需要 toMillis()。 */
interface TimestampLike {
  toMillis(): number;
}

/** 篩選、搜尋、排序用到的欄位。瀏覽器端的 Todo 與伺服器端讀出的待辦都符合。 */
export interface ViewableTodo {
  title: string;
  note: string;
  location: string;
  listId: string | null;
  important: boolean;
  dueDate: string | null;
  dueTime: string | null;
  done: boolean;
  doneAt: TimestampLike | null;
  order: string;
  purgeAt: TimestampLike | null;
  createdAt: TimestampLike;
}

/** 排序方式：依日期（預設），或依使用者拖曳出來的順序。 */
export type SortMode = "date" | "manual";

export type TodoViewKey = "all" | "today" | "important" | "done";

export const TODO_VIEWS: ReadonlyArray<{ key: TodoViewKey; label: string }> = [
  { key: "all", label: "全部" },
  { key: "today", label: "今天" },
  { key: "important", label: "重要" },
  { key: "done", label: "已完成" },
];

/** 清單篩選：全部清單、只看收件匣、或指定清單。 */
export type ListFilter =
  | { kind: "all" }
  | { kind: "inbox" }
  | { kind: "list"; id: string };

function matchesList(todo: ViewableTodo, filter: ListFilter): boolean {
  switch (filter.kind) {
    case "all":
      return true;
    case "inbox":
      return todo.listId === null;
    case "list":
      return todo.listId === filter.id;
  }
}

function matchesView(todo: ViewableTodo, view: TodoViewKey, today: string): boolean {
  switch (view) {
    case "today":
      return !todo.done && todo.dueDate !== null && todo.dueDate <= today;
    case "important":
      return !todo.done && todo.important;
    case "all":
      return !todo.done;
    case "done":
      return todo.done;
  }
}

/** 未完成：到期日由近到遠（無到期日排後），同日依時間（無時間排後），再依建立時間；已完成：完成時間新到舊。 */
function compareTodos(view: TodoViewKey, sort: SortMode = "date"): (a: ViewableTodo, b: ViewableTodo) => number {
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
function compareManual(a: ViewableTodo, b: ViewableTodo): number {
  if (a.order !== b.order) {
    if (a.order === "") return 1;
    if (b.order === "") return -1;
    return a.order < b.order ? -1 : 1;
  }
  return a.createdAt.toMillis() - b.createdAt.toMillis();
}

export function isTrashed(todo: ViewableTodo): boolean {
  return todo.purgeAt !== null;
}

export function visibleTodos<T extends ViewableTodo>(
  todos: readonly T[],
  view: TodoViewKey,
  filter: ListFilter,
  today: string,
  sort: SortMode = "date",
): T[] {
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
export function searchTodos<T extends ViewableTodo>(
  todos: readonly T[],
  queryText: string,
  listNames: ReadonlyMap<string, string>,
): T[] {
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

/** 垃圾桶項目（待辦與每日項目共用）：purgeAt 不為 null 即在垃圾桶。 */
export interface Trashable {
  purgeAt: TimestampLike | null;
}

/** 垃圾桶內容（最近刪除的在前）。TTL 最多晚一天才真正刪除，已過期的先隱藏。 */
export function trashedItems<T extends Trashable>(items: readonly T[], nowMs: number): T[] {
  return items
    .filter((item) => item.purgeAt !== null && item.purgeAt.toMillis() > nowMs)
    .sort((a, b) => (b.purgeAt?.toMillis() ?? 0) - (a.purgeAt?.toMillis() ?? 0));
}

/** 垃圾桶項目還剩幾天（至少 1）。 */
export function trashDaysLeft(item: Trashable, nowMs: number): number {
  return Math.max(1, Math.ceil(((item.purgeAt?.toMillis() ?? nowMs) - nowMs) / DAY_MS));
}

export type DueTone = "overdue" | "today" | "later";

export interface DueLabel {
  text: string;
  tone: DueTone;
}

/** 已完成的待辦不標逾期與今天，只顯示日期。 */
export function dueLabel(dueDate: string, today: string, done: boolean): DueLabel {
  if (done) return { text: dueDate.slice(5).replace("-", "/"), tone: "later" };
  if (dueDate < today) return { text: `逾期 ${dueDate.slice(5).replace("-", "/")}`, tone: "overdue" };
  if (dueDate === today) return { text: "今天", tone: "today" };
  return { text: dueDate.slice(5).replace("-", "/"), tone: "later" };
}
