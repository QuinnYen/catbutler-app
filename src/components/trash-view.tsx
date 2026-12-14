"use client";

import { useState } from "react";
import { getDb } from "@/lib/firebase";
import { deleteTodo, emptyTrash, restoreTodo } from "@/lib/todo-store";
import { trashDaysLeft, trashedTodos } from "@/lib/todo-view";
import type { Todo } from "@/schemas/todo";
import { TRASH_DAYS } from "@/schemas/todo-input";

interface TrashViewProps {
  uid: string;
  todos: readonly Todo[];
  listNames: ReadonlyMap<string, string>;
  onFail: (message: string) => void;
}

/** 垃圾桶：可還原或永久刪除，永久刪除與清空都要按兩次確認。 */
export function TrashView({ uid, todos, listNames, onFail }: TrashViewProps) {
  const [confirming, setConfirming] = useState<string | "all" | null>(null);
  const [now] = useState(() => Date.now());
  const items = trashedTodos(todos, now);

  function handleRestore(todo: Todo) {
    restoreTodo(getDb(), uid, todo.id).catch(() => onFail("還原失敗，已復原，請再試一次"));
  }

  function handleDelete(todo: Todo) {
    setConfirming(null);
    deleteTodo(getDb(), uid, todo.id).catch(() => onFail("刪除失敗，已復原，請再試一次"));
  }

  function handleEmpty() {
    setConfirming(null);
    emptyTrash(getDb(), uid).catch(() => onFail("清空失敗，已復原，請再試一次"));
  }

  return (
    <section aria-label="垃圾桶" className="mt-4">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm">已刪除的待辦保留 {TRASH_DAYS} 天，到期自動永久刪除。</p>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={confirming === "all" ? handleEmpty : () => setConfirming("all")}
            className="min-h-10 shrink-0 rounded-xl border-[3px] border-red-700 bg-white px-3 text-sm font-bold text-red-700"
          >
            {confirming === "all" ? "確定清空？" : "清空"}
          </button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="mt-8 text-center text-sm">垃圾桶是空的</p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {items.map((todo) => {
            const listName = todo.listId ? listNames.get(todo.listId) : undefined;
            return (
              <li key={todo.id} className="neo-box !rounded-2xl !p-3 !shadow-[3px_3px_0_var(--foreground)]">
                <span className="flex items-center gap-2 font-bold">
                  {listName ? (
                    <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs">
                      {listName}
                    </span>
                  ) : null}
                  <span className="min-w-0 break-words">{todo.title}</span>
                </span>
                <span className="mt-0.5 block text-xs opacity-75">還剩 {trashDaysLeft(todo, now)} 天</span>
                <span className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleRestore(todo)}
                    className="min-h-10 rounded-xl border-[3px] border-foreground bg-mint px-4 text-sm font-bold"
                  >
                    還原
                  </button>
                  <button
                    type="button"
                    onClick={confirming === todo.id ? () => handleDelete(todo) : () => setConfirming(todo.id)}
                    className="min-h-10 rounded-xl border-[3px] border-red-700 bg-white px-4 text-sm font-bold text-red-700"
                  >
                    {confirming === todo.id ? "確定永久刪除？" : "永久刪除"}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
