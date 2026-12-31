"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BrushCleaning, ChevronDown, Folder, Ellipsis, Search, ArrowUpDown, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { SortableTodoList } from "@/components/sortable-todo-list";
import { TodoEditor } from "@/components/todo-editor";
import { TodoRow } from "@/components/todo-row";
import { TrashView } from "@/components/trash-view";
import { useUpdateAvailable } from "@/components/update-toast";
import { todayTaipei } from "@/lib/date";
import { getDb } from "@/lib/firebase";
import { readSortMode, subscribeSortMode, writeSortMode } from "@/lib/sort-pref";
import {
  deleteTodo,
  emptyTrash,
  restoreTodo,
  setTodoDone,
  setTodoImportant,
  setTodoOrders,
  subscribeLists,
  subscribeTodos,
  trashDoneTodos,
} from "@/lib/todo-store";
import {
  TODO_VIEWS,
  reorderedOrders,
  searchTodos,
  trashDaysLeft,
  trashedItems,
  visibleTodos,
  type ListFilter,
  type SortMode,
  type TodoViewKey,
} from "@/lib/todo-view";
import type { Todo, TodoList } from "@/schemas/todo";
import { TRASH_DAYS } from "@/schemas/todo-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { inputClassName } from "@/components/ui/input";

interface TodoBoardProps {
  uid: string;
}

/** 待辦彈窗：新增，或編輯指定的待辦。 */
type TodoSheetState = { mode: "new" } | { mode: "edit"; id: string };
/** 主畫面、垃圾桶、搜尋三種畫面。 */
type Screen = "main" | "trash" | "search";

const EMPTY_TEXT: Record<TodoViewKey, string> = {
  all: "還沒有待辦，按「新增」寫下第一件事",
  today: "今天沒有要做的事",
  important: "還沒有標記重要的待辦，點卡片上的愛心",
  done: "還沒有完成的待辦",
};

const ICON_BUTTON =
  "flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-white shadow-[3px_3px_0_var(--foreground)]";

function filterLabel(filter: ListFilter, lists: readonly TodoList[]): string {
  if (filter.kind === "all") return "全部";
  if (filter.kind === "inbox") return "未分類";
  return lists.find((list) => list.id === filter.id)?.name ?? "全部";
}

function sameFilter(a: ListFilter, b: ListFilter): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === "list" && b.kind === "list" ? a.id === b.id : true;
}

export function TodoBoard({ uid }: TodoBoardProps) {
  const router = useRouter();
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [lists, setLists] = useState<TodoList[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [view, setView] = useState<TodoViewKey>("all");
  const [selectedFilter, setSelectedFilter] = useState<ListFilter>({ kind: "all" });
  const [todoSheet, setTodoSheet] = useState<TodoSheetState | null>(null);
  const [screen, setScreen] = useState<Screen>("main");
  const [query, setQuery] = useState("");
  const sortMode = useSyncExternalStore<SortMode>(subscribeSortMode, readSortMode, () => "date");
  // 垃圾桶「已過期」的判斷以載入頁面的時間為準，夠用；TTL 本來就最多晚一天才刪。
  const [loadedAt] = useState(() => Date.now());
  const updateAvailable = useUpdateAvailable();

  useEffect(() => {
    const db = getDb();
    const onError = () => setLoadError("讀取失敗，請重新整理頁面");
    const unsubTodos = subscribeTodos(db, uid, setTodos, onError);
    const unsubLists = subscribeLists(db, uid, setLists, onError);
    return () => {
      unsubTodos();
      unsubLists();
    };
  }, [uid]);

  // 選到的分類被刪掉（含在另一台裝置刪除）時，回到「全部」。
  const filter = useMemo<ListFilter>(() => {
    if (selectedFilter.kind !== "list" || !lists) return selectedFilter;
    const stillExists = lists.some((list) => list.id === selectedFilter.id);
    return stillExists ? selectedFilter : { kind: "all" };
  }, [selectedFilter, lists]);

  const today = todayTaipei();
  const manualActive = sortMode === "manual" && view !== "done";
  const shown = useMemo(
    () => (todos ? visibleTodos(todos, view, filter, today, sortMode) : []),
    [todos, view, filter, today, sortMode],
  );
  const listNames = useMemo(
    () => new Map((lists ?? []).map((list) => [list.id, list.name])),
    [lists],
  );
  const results = useMemo(
    () => (todos && screen === "search" ? searchTodos(todos, query, listNames) : []),
    [todos, screen, query, listNames],
  );
  const trashCount = todos ? trashedItems(todos, loadedAt).length : 0;
  const editingTodo =
    todoSheet?.mode === "edit" ? (todos?.find((todo) => todo.id === todoSheet.id) ?? null) : null;
  const todoSheetOpen = todoSheet?.mode === "new" || (todoSheet?.mode === "edit" && editingTodo !== null);

  function handleToggle(todo: Todo) {
    setActionError(null);
    setTodoDone(getDb(), uid, todo.id, !todo.done).catch(() =>
      setActionError("更新失敗，已還原，請再試一次"),
    );
  }

  function handleToggleImportant(todo: Todo) {
    setActionError(null);
    setTodoImportant(getDb(), uid, todo.id, !todo.important).catch(() =>
      setActionError("更新失敗，已還原，請再試一次"),
    );
  }

  function handleOpen(todo: Todo) {
    setTodoSheet({ mode: "edit", id: todo.id });
  }

  function handleTrashDone() {
    setActionError(null);
    trashDoneTodos(getDb(), uid).catch(() => setActionError("清除失敗，已還原，請再試一次"));
  }

  function handleReorder(orderedIds: string[]) {
    setActionError(null);
    const current = new Map(shown.map((todo) => [todo.id, todo.order]));
    const changed = reorderedOrders(orderedIds, current);
    if (changed.length === 0) return;
    setTodoOrders(getDb(), uid, changed).catch(() => setActionError("排序失敗，已還原，請再試一次"));
  }

  function renderRow(todo: Todo) {
    return (
      <TodoRow
        key={todo.id}
        todo={todo}
        listName={todo.listId ? listNames.get(todo.listId) : undefined}
        today={today}
        onToggle={handleToggle}
        onOpen={handleOpen}
        onToggleImportant={handleToggleImportant}
      />
    );
  }

  function header() {
    if (screen === "search") {
      return (
        <header className="flex items-center gap-2">
          <button
            type="button"
            aria-label="離開搜尋"
            onClick={() => {
              setScreen("main");
              setQuery("");
            }}
            className={`${ICON_BUTTON} text-xl font-black`}
          >
            ‹
          </button>
          <label className={cn(inputClassName, "flex min-h-11 flex-1 items-center gap-2 !rounded-xl font-bold")}>
            <Search size={18} />
            <input
              type="search"
              value={query}
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜尋標題、備註、地點、分類"
              aria-label="搜尋待辦"
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </label>
        </header>
      );
    }
    if (screen === "trash") {
      return (
        <header className="flex items-center gap-3">
          <Button type="button"
            onClick={() => setScreen("main")}
            className="flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]"
>
            ‹ 返回
          </Button>
          <h1 className="flex-1 text-2xl font-black">垃圾桶</h1>
        </header>
      );
    }
    return (
      <header className="flex items-center gap-2">
        <Link href="/app" className={cn(buttonVariants(), "flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]")}>
          ‹ 首頁
        </Link>
        <h1 className="min-w-0 flex-1 whitespace-nowrap text-2xl font-black">待辦清單</h1>
        <button type="button" aria-label="搜尋" onClick={() => setScreen("search")} className={ICON_BUTTON}>
          <Search size={20} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="更多" className={ICON_BUTTON}>
              <Ellipsis size={20} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={() => setScreen("trash")}>
              <Trash2 size={20} />
              垃圾桶
              {trashCount > 0 ? (
                <span className="ml-auto rounded-full border-2 border-foreground bg-lemon px-2 text-xs">
                  {trashCount}
                </span>
              ) : null}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push("/app/todos/categories")}>
              <Folder size={20} />
              管理分類
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={handleTrashDone}>
              <BrushCleaning size={20} />
              清除全部已完成
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    );
  }

  const ready = !loadError && todos !== null && lists !== null;

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      {header()}

      {loadError ? <p className="mt-6 text-sm font-bold text-red-700">{loadError}</p> : null}
      {!loadError && (!todos || !lists) ? <p className="mt-6 text-sm">載入待辦中…</p> : null}
      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      {ready && screen === "trash" ? (
        <TrashView
          noun="待辦"
          retentionDays={TRASH_DAYS}
          items={trashedItems(todos, loadedAt).map((todo) => ({
            id: todo.id,
            title: todo.title,
            label: todo.listId ? listNames.get(todo.listId) : undefined,
            daysLeft: trashDaysLeft(todo, loadedAt),
          }))}
          onRestore={(id) => {
            setActionError(null);
            restoreTodo(getDb(), uid, id).catch(() => setActionError("還原失敗，已復原，請再試一次"));
          }}
          onDelete={(id) => {
            setActionError(null);
            deleteTodo(getDb(), uid, id).catch(() => setActionError("刪除失敗，已復原，請再試一次"));
          }}
          onEmpty={() => {
            setActionError(null);
            emptyTrash(getDb(), uid).catch(() => setActionError("清空失敗，已復原，請再試一次"));
          }}
        />
      ) : null}

      {ready && screen === "search" ? (
        <section className="mt-4" aria-label="搜尋結果">
          {query.trim() === "" ? (
            <p className="mt-8 text-center text-sm">輸入關鍵字搜尋全部待辦（含已完成）</p>
          ) : results.length === 0 ? (
            <p className="mt-8 text-center text-sm">找不到符合的待辦</p>
          ) : (
            <>
              <p className="text-sm font-bold">找到 {results.length} 筆</p>
              <ul className="mt-3 grid gap-2.5">{results.map(renderRow)}</ul>
            </>
          )}
        </section>
      ) : null}

      {ready && screen === "main" ? (
        <section className="mt-4" aria-label="待辦清單">
          <div
            className="grid grid-cols-4 overflow-hidden rounded-2xl border-[3px] border-foreground bg-white shadow-[3px_3px_0_var(--foreground)]"
            role="tablist"
            aria-label="檢視"
          >
            {TODO_VIEWS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={view === item.key}
                onClick={() => setView(item.key)}
                className={`min-h-11 border-r-[3px] border-foreground text-sm font-bold last:border-r-0 ${
                  view === item.key ? "bg-mint" : "bg-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="選擇分類"
                  className="flex min-h-11 max-w-full items-center gap-2 rounded-xl border-[3px] border-foreground bg-white px-3 text-sm font-bold shadow-[3px_3px_0_var(--foreground)] hover:bg-lemon"
                >
                  <span className="truncate">分類：{filterLabel(filter, lists)}</span>
                  <ChevronDown size={16} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
                <DropdownMenuItem
                  className={sameFilter(filter, { kind: "all" }) ? "bg-mint" : undefined}
                  onSelect={() => setSelectedFilter({ kind: "all" })}
                >
                  全部
                </DropdownMenuItem>
                <DropdownMenuItem
                  className={sameFilter(filter, { kind: "inbox" }) ? "bg-mint" : undefined}
                  onSelect={() => setSelectedFilter({ kind: "inbox" })}
                >
                  未分類
                </DropdownMenuItem>
                {lists
                  .toSorted((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis())
                  .map((list) => (
                    <DropdownMenuItem
                      key={list.id}
                      className={filter.kind === "list" && filter.id === list.id ? "bg-mint" : undefined}
                      onSelect={() => setSelectedFilter({ kind: "list", id: list.id })}
                    >
                      <span className="truncate">{list.name}</span>
                    </DropdownMenuItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              type="button"
              aria-label={sortMode === "manual" ? "手動排序中，點一下改回日期排序" : "日期排序，點一下改為手動排序"}
              aria-pressed={sortMode === "manual"}
              title={sortMode === "manual" ? "手動排序（拖曳右側三槓）" : "日期排序"}
              onClick={() => writeSortMode(sortMode === "manual" ? "date" : "manual")}
              className={`ml-auto flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground shadow-[3px_3px_0_var(--foreground)] ${
                sortMode === "manual" ? "bg-lemon" : "bg-white"
              }`}
            >
              <ArrowUpDown size={20} />
            </button>
          </div>

          {shown.length === 0 ? (
            <p className="mt-8 text-center text-sm">{EMPTY_TEXT[view]}</p>
          ) : manualActive ? (
            <SortableTodoList
              todos={shown}
              listNames={listNames}
              today={today}
              onToggle={handleToggle}
              onOpen={handleOpen}
              onToggleImportant={handleToggleImportant}
              onReorder={handleReorder}
            />
          ) : (
            <ul className="mt-3 grid gap-2.5">{shown.map(renderRow)}</ul>
          )}
          <div className="h-24" aria-hidden="true" />

          {/* 浮動新增鈕：對齊內容寬度；有「新版本」提示時往上讓開 */}
          <div className="safe-px pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20">
            <div className={`mx-auto flex max-w-2xl justify-end ${updateAvailable ? "mb-[4.5rem]" : ""}`}>
              <Button variant="brand"
                type="button"
                onClick={() => setTodoSheet({ mode: "new" })}
                className="pointer-events-auto !min-h-14 rounded-full px-5 text-base font-black shadow-[4px_4px_0_var(--foreground)]"
>
                ＋ 新增
              </Button>
            </div>
          </div>
        </section>
      ) : null}

        <Dialog open={todoSheetOpen} onOpenChange={(open) => !open && setTodoSheet(null)}>
          <DialogContent>
            {todoSheetOpen ? (
              <TodoEditor
                key={editingTodo?.id ?? "new"}
                uid={uid}
                todo={editingTodo}
                defaults={{
                  dueDate: today,
                  listId: filter.kind === "list" ? filter.id : null,
                }}
                lists={lists ?? []}
                onDone={() => setTodoSheet(null)}
                onFail={setActionError}
              />
            ) : null}
          </DialogContent>
        </Dialog>
    </div>
  );
}
