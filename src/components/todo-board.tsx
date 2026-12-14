"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ListEditor } from "@/components/list-editor";
import { Sheet } from "@/components/sheet";
import { TodoEditor } from "@/components/todo-editor";
import { todayTaipei } from "@/lib/date";
import { getDb } from "@/lib/firebase";
import {
  clearDoneTodos,
  createTodo,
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
import { TODO_TITLE_MAX, todoInputSchema, type Todo, type TodoList } from "@/schemas/todo";

interface TodoBoardProps {
  uid: string;
}

type ListSheetState = { mode: "new" } | { mode: "edit"; id: string };

const EMPTY_TEXT: Record<TodoViewKey, string> = {
  today: "今天沒有要做的事",
  upcoming: "沒有設定到期日的待辦",
  all: "還沒有待辦，在上面輸入一件吧",
  done: "還沒有完成的待辦",
};

const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "text-red-600",
  today: "text-brand",
  later: "opacity-60",
};

function tabClass(selected: boolean): string {
  return `min-h-11 shrink-0 rounded-xl px-4 text-sm ${
    selected ? "bg-brand font-medium text-white" : "border border-foreground/20"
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
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [listSheet, setListSheet] = useState<ListSheetState | null>(null);
  const [draft, setDraft] = useState("");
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

  // 選到的清單被刪掉（含在另一台裝置刪除）時，回到「全部」。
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
  const editingTodo = todos?.find((todo) => todo.id === editingTodoId) ?? null;
  const editingList =
    listSheet?.mode === "edit" ? (lists?.find((list) => list.id === listSheet.id) ?? null) : null;
  const listSheetOpen = listSheet?.mode === "new" || (listSheet?.mode === "edit" && editingList !== null);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    const parsed = todoInputSchema.safeParse({
      title: draft,
      note: "",
      dueDate: view === "today" ? today : null,
      listId: filter.kind === "list" ? filter.id : null,
    });
    if (!parsed.success) {
      if (draft.trim() !== "") setActionError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    setDraft("");
    try {
      await createTodo(getDb(), uid, parsed.data);
    } catch {
      setDraft(parsed.data.title);
      setActionError("新增失敗，請再試一次");
    }
  }

  async function handleToggle(todo: Todo) {
    setActionError(null);
    try {
      await setTodoDone(getDb(), uid, todo.id, !todo.done);
    } catch {
      setActionError("更新失敗，請再試一次");
    }
  }

  async function handleClearDone() {
    setActionError(null);
    setConfirmClear(false);
    try {
      await clearDoneTodos(getDb(), uid);
    } catch {
      setActionError("清除失敗，請再試一次");
    }
  }

  if (loadError) return <p className="mt-6 text-sm text-red-600">{loadError}</p>;
  if (!todos || !lists) return <p className="mt-6 text-sm opacity-70">載入待辦中…</p>;

  return (
    <section className="mt-6" aria-label="待辦清單">
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={TODO_TITLE_MAX}
          placeholder="新增待辦，按 Enter"
          aria-label="新增待辦"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-foreground/20 bg-transparent px-3"
        />
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-xl bg-brand px-4 font-medium text-white"
        >
          新增
        </button>
      </form>
      {actionError ? <p className="mt-2 text-sm text-red-600">{actionError}</p> : null}

      <div className="mt-4 grid grid-cols-4 gap-2" role="tablist" aria-label="檢視">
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

      <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1" aria-label="清單">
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
          收件匣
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
                    aria-label={`編輯清單 ${list.name}`}
                    onClick={() => setListSheet({ mode: "edit", id: list.id })}
                    className="min-h-11 min-w-11 rounded-xl border border-foreground/20"
                  >
                    ⋯
                  </button>
                ) : null}
              </div>
            );
          })}
        <button
          type="button"
          aria-label="新增清單"
          onClick={() => setListSheet({ mode: "new" })}
          className="min-h-11 min-w-11 shrink-0 rounded-xl border border-dashed border-foreground/30"
        >
          ＋
        </button>
      </div>

      {view === "done" && shown.length > 0 ? (
        <button
          type="button"
          onClick={confirmClear ? handleClearDone : () => setConfirmClear(true)}
          className="mt-3 min-h-11 rounded-xl border border-red-600/40 px-4 text-sm text-red-600"
        >
          {confirmClear ? "確定清除全部已完成？再按一次" : "清除全部已完成"}
        </button>
      ) : null}

      {shown.length === 0 ? (
        <p className="mt-6 text-center text-sm opacity-60">{EMPTY_TEXT[view]}</p>
      ) : (
        <ul className="mt-2">
          {shown.map((todo) => {
            const due = todo.dueDate ? dueLabel(todo.dueDate, today) : null;
            const listName = todo.listId ? listNames.get(todo.listId) : undefined;
            return (
              <li key={todo.id} className="flex items-center border-b border-foreground/10">
                <button
                  type="button"
                  aria-label={todo.done ? "標為未完成" : "標為完成"}
                  onClick={() => handleToggle(todo)}
                  className="flex size-11 shrink-0 items-center justify-center"
                >
                  <span
                    className={`size-5 rounded-full border-2 ${
                      todo.done ? "border-brand bg-brand" : "border-foreground/40"
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTodoId(todo.id)}
                  className="min-h-11 min-w-0 flex-1 py-2 text-left"
                >
                  <span className={`block break-words ${todo.done ? "line-through opacity-50" : ""}`}>
                    {todo.title}
                  </span>
                  {due || listName ? (
                    <span className="mt-0.5 flex gap-2 text-xs">
                      {due ? <span className={DUE_TONE_CLASS[due.tone]}>{due.text}</span> : null}
                      {listName ? <span className="opacity-60">{listName}</span> : null}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={editingTodo !== null} title="編輯待辦" onClose={() => setEditingTodoId(null)}>
        {editingTodo ? (
          <TodoEditor
            key={editingTodo.id}
            uid={uid}
            todo={editingTodo}
            lists={lists}
            onDone={() => setEditingTodoId(null)}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={listSheetOpen}
        title={listSheet?.mode === "new" ? "新增清單" : "編輯清單"}
        onClose={() => setListSheet(null)}
      >
        {listSheetOpen ? (
          <ListEditor
            key={editingList?.id ?? "new"}
            uid={uid}
            list={editingList}
            onDone={(createdId) => {
              setListSheet(null);
              if (createdId) setSelectedFilter({ kind: "list", id: createdId });
            }}
          />
        ) : null}
      </Sheet>
    </section>
  );
}
