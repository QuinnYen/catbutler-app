"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ListEditor } from "@/components/list-editor";
import { Sheet } from "@/components/sheet";
import { TodoEditor } from "@/components/todo-editor";
import { todayTaipei } from "@/lib/date";
import { getDb } from "@/lib/firebase";
import { repeatSummary } from "@/lib/todo-format";
import {
  clearDoneTodos,
  setTodoDone,
  subscribeLists,
  subscribeTodos,
} from "@/lib/todo-store";
import {
  TODO_VIEWS,
  dueLabel,
  visibleTodos,
  type DueTone,
  type ListFilter,
  type TodoViewKey,
} from "@/lib/todo-view";
import type { Todo, TodoList } from "@/schemas/todo";

interface TodoBoardProps {
  uid: string;
}

type ListSheetState = { mode: "new" } | { mode: "edit"; id: string };
/** 待辦彈窗：新增，或編輯指定的待辦。 */
type TodoSheetState = { mode: "new" } | { mode: "edit"; id: string };

const EMPTY_TEXT: Record<TodoViewKey, string> = {
  today: "今天沒有要做的事",
  upcoming: "沒有設定日期的待辦",
  all: "還沒有待辦，按「新增」寫下第一件事",
  done: "還沒有完成的待辦",
};

const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "text-red-700",
  today: "",
  later: "",
};

function tabClass(selected: boolean): string {
  return `min-h-11 shrink-0 rounded-xl border-[3px] border-foreground px-4 text-sm font-bold ${
    selected ? "bg-mint" : "bg-white"
  }`;
}

function sameFilter(a: ListFilter, b: ListFilter): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === "list" && b.kind === "list" ? a.id === b.id : true;
}

export function TodoBoard({ uid }: TodoBoardProps) {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [lists, setLists] = useState<TodoList[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [view, setView] = useState<TodoViewKey>("today");
  const [selectedFilter, setSelectedFilter] = useState<ListFilter>({ kind: "all" });
  const [todoSheet, setTodoSheet] = useState<TodoSheetState | null>(null);
  const [listSheet, setListSheet] = useState<ListSheetState | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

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
  const shown = useMemo(
    () => (todos ? visibleTodos(todos, view, filter, today) : []),
    [todos, view, filter, today],
  );
  const listNames = useMemo(
    () => new Map((lists ?? []).map((list) => [list.id, list.name])),
    [lists],
  );
  const editingTodo =
    todoSheet?.mode === "edit" ? (todos?.find((todo) => todo.id === todoSheet.id) ?? null) : null;
  const todoSheetOpen = todoSheet?.mode === "new" || (todoSheet?.mode === "edit" && editingTodo !== null);
  const editingList =
    listSheet?.mode === "edit" ? (lists?.find((list) => list.id === listSheet.id) ?? null) : null;
  const listSheetOpen = listSheet?.mode === "new" || (listSheet?.mode === "edit" && editingList !== null);

  function handleToggle(todo: Todo) {
    setActionError(null);
    setTodoDone(getDb(), uid, todo.id, !todo.done).catch(() =>
      setActionError("更新失敗，已還原，請再試一次"),
    );
  }

  function handleClearDone() {
    setActionError(null);
    setConfirmClear(false);
    clearDoneTodos(getDb(), uid).catch(() => setActionError("清除失敗，已還原，請再試一次"));
  }

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      <header className="flex items-center gap-3">
        <Link href="/app" className="neo-btn flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]">
          ‹ 首頁
        </Link>
        <h1 className="flex-1 text-2xl font-black">待辦清單</h1>
        <button
          type="button"
          onClick={() => setTodoSheet({ mode: "new" })}
          className="neo-btn rounded-full bg-brand shadow-[3px_3px_0_var(--foreground)]"
        >
          ＋ 新增
        </button>
      </header>

      {loadError ? <p className="mt-6 text-sm font-bold text-red-700">{loadError}</p> : null}
      {!loadError && (!todos || !lists) ? <p className="mt-6 text-sm">載入待辦中…</p> : null}
      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      {!loadError && todos && lists ? (
        <section className="mt-4" aria-label="待辦清單">
          <div className="grid grid-cols-4 gap-2" role="tablist" aria-label="檢視">
            {TODO_VIEWS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={view === item.key}
                onClick={() => {
                  setView(item.key);
                  setConfirmClear(false);
                }}
                className={tabClass(view === item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1" aria-label="分類">
            <button
              type="button"
              onClick={() => setSelectedFilter({ kind: "all" })}
              className={tabClass(sameFilter(filter, { kind: "all" }))}
            >
              全部
            </button>
            <button
              type="button"
              onClick={() => setSelectedFilter({ kind: "inbox" })}
              className={tabClass(sameFilter(filter, { kind: "inbox" }))}
            >
              未分類
            </button>
            {lists
              .toSorted((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis())
              .map((list) => {
                const selected = filter.kind === "list" && filter.id === list.id;
                return (
                  <div key={list.id} className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedFilter({ kind: "list", id: list.id })}
                      className={tabClass(selected)}
                    >
                      {list.name}
                    </button>
                    {selected ? (
                      <button
                        type="button"
                        aria-label={`編輯分類 ${list.name}`}
                        onClick={() => setListSheet({ mode: "edit", id: list.id })}
                        className="min-h-11 min-w-11 rounded-xl border-[3px] border-foreground bg-white font-black"
                      >
                        ⋯
                      </button>
                    ) : null}
                  </div>
                );
              })}
            <button
              type="button"
              aria-label="新增分類"
              onClick={() => setListSheet({ mode: "new" })}
              className="min-h-11 min-w-11 shrink-0 rounded-xl border-[3px] border-dashed border-foreground bg-white font-black"
            >
              ＋
            </button>
          </div>

          {view === "done" && shown.length > 0 ? (
            <button
              type="button"
              onClick={confirmClear ? handleClearDone : () => setConfirmClear(true)}
              className="mt-3 min-h-11 rounded-xl border-[3px] border-red-700 bg-white px-4 text-sm font-bold text-red-700"
            >
              {confirmClear ? "確定清除全部已完成？再按一次" : "清除全部已完成"}
            </button>
          ) : null}

          {shown.length === 0 ? (
            <p className="mt-8 text-center text-sm">{EMPTY_TEXT[view]}</p>
          ) : (
            <ul className="mt-3 grid gap-2.5">
              {shown.map((todo) => {
                const due = todo.dueDate ? dueLabel(todo.dueDate, today) : null;
                const listName = todo.listId ? listNames.get(todo.listId) : undefined;
                return (
                  <li key={todo.id} className="neo-box flex items-center !rounded-2xl !shadow-[3px_3px_0_var(--foreground)]">
                    <button
                      type="button"
                      aria-label={todo.done ? "標為未完成" : "標為完成"}
                      onClick={() => handleToggle(todo)}
                      className="flex size-11 shrink-0 items-center justify-center"
                    >
                      <span
                        className={`size-5 rounded-md border-[3px] border-foreground ${
                          todo.done ? "bg-mint" : "bg-white"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTodoSheet({ mode: "edit", id: todo.id })}
                      className="min-h-11 min-w-0 flex-1 py-1.5 pr-3 text-left"
                    >
                      <span
                        className={`flex items-center gap-2 font-bold ${todo.done ? "line-through opacity-50" : ""}`}
                      >
                        {listName ? (
                          <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs">
                            {listName}
                          </span>
                        ) : null}
                        <span className="min-w-0 break-words">{todo.title}</span>
                      </span>
                      {due || todo.repeat || todo.reminders.length > 0 ? (
                        <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
                          {due ? (
                            <span className={`font-bold ${DUE_TONE_CLASS[due.tone]}`}>
                              {due.text}
                              {todo.dueTime ? ` ${todo.dueTime}` : ""}
                            </span>
                          ) : null}
                          {todo.repeat ? (
                            <span className="opacity-75">{repeatSummary(todo.repeat, todo.dueDate, false)}</span>
                          ) : null}
                          {todo.reminders.length > 0 ? (
                            <span className="opacity-75">提醒 {todo.reminders.length}</span>
                          ) : null}
                        </span>
                      ) : null}
                      {todo.location ? (
                        <span className="mt-0.5 block text-xs opacity-75">{todo.location}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <Sheet open={todoSheetOpen} title="待辦" onClose={() => setTodoSheet(null)}>
            {todoSheetOpen ? (
              <TodoEditor
                key={editingTodo?.id ?? "new"}
                uid={uid}
                todo={editingTodo}
                defaults={{
                  dueDate: view === "today" ? today : null,
                  listId: filter.kind === "list" ? filter.id : null,
                }}
                lists={lists}
                onDone={() => setTodoSheet(null)}
                onFail={setActionError}
              />
            ) : null}
          </Sheet>

          <Sheet open={listSheetOpen} title="分類" onClose={() => setListSheet(null)}>
            {listSheetOpen ? (
              <ListEditor
                key={editingList?.id ?? "new"}
                uid={uid}
                list={editingList}
                onFail={setActionError}
                onDone={(createdId) => {
                  setListSheet(null);
                  if (createdId) setSelectedFilter({ kind: "list", id: createdId });
                }}
              />
            ) : null}
          </Sheet>
        </section>
      ) : null}
    </div>
  );
}
