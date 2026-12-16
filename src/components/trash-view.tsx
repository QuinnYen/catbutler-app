"use client";

import { useState } from "react";
import { CloseIcon, RestoreIcon } from "@/components/icons";
import { Sheet, SheetBody, SheetFooter, SheetHeader } from "@/components/sheet";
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

type Pending = { kind: "restore" | "delete"; todo: Todo } | { kind: "empty" };

/** 垃圾桶：還原、永久刪除、清空都先跳出確認框。 */
export function TrashView({ uid, todos, listNames, onFail }: TrashViewProps) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [now] = useState(() => Date.now());
  const items = trashedTodos(todos, now);

  function handleRestore(todo: Todo) {
    setPending(null);
    restoreTodo(getDb(), uid, todo.id).catch(() => onFail("還原失敗，已復原，請再試一次"));
  }

  function handleDelete(todo: Todo) {
    setPending(null);
    deleteTodo(getDb(), uid, todo.id).catch(() => onFail("刪除失敗，已復原，請再試一次"));
  }

  function handleEmpty() {
    setPending(null);
    emptyTrash(getDb(), uid).catch(() => onFail("清空失敗，已復原，請再試一次"));
  }

  return (
    <section aria-label="垃圾桶" className="mt-4">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm">已刪除的待辦保留 {TRASH_DAYS} 天，到期自動永久刪除。</p>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => setPending({ kind: "empty" })}
            className="min-h-10 shrink-0 rounded-xl border-[3px] border-red-700 bg-white px-3 text-sm font-bold text-red-700"
          >
            清空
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
              <li
                key={todo.id}
                className="neo-box flex items-center gap-2 !rounded-xl !p-2 !pl-3 !shadow-[2px_2px_0_var(--foreground)]"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-bold">
                    {listName ? (
                      <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs">
                        {listName}
                      </span>
                    ) : null}
                    <span className="min-w-0 break-words">{todo.title}</span>
                  </span>
                  <span className="block text-xs opacity-75">還剩 {trashDaysLeft(todo, now)} 天</span>
                </span>
                <button
                  type="button"
                  aria-label="還原"
                  onClick={() => setPending({ kind: "restore", todo })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-mint"
                >
                  <RestoreIcon size={18} />
                </button>
                <button
                  type="button"
                  aria-label="永久刪除"
                  onClick={() => setPending({ kind: "delete", todo })}
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-red-700 bg-white text-red-700"
                >
                  <CloseIcon size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Sheet open={pending !== null} title="確認" onClose={() => setPending(null)}>
        {pending ? (
          <>
            <SheetHeader title={confirmTitle(pending)} />
            <SheetBody>
              <p className="text-sm">{confirmMessage(pending)}</p>
            </SheetBody>
            <SheetFooter>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="min-h-11 flex-1 rounded-xl border-[3px] border-foreground bg-white font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pending.kind === "restore") handleRestore(pending.todo);
                  else if (pending.kind === "delete") handleDelete(pending.todo);
                  else handleEmpty();
                }}
                className={`min-h-11 flex-1 rounded-xl border-[3px] font-bold ${
                  pending.kind === "restore"
                    ? "border-foreground bg-mint"
                    : "border-red-700 bg-red-700 text-white"
                }`}
              >
                {pending.kind === "restore" ? "還原" : pending.kind === "delete" ? "永久刪除" : "清空"}
              </button>
            </SheetFooter>
          </>
        ) : null}
      </Sheet>
    </section>
  );
}

function confirmTitle(pending: Pending): string {
  if (pending.kind === "restore") return "還原這個待辦？";
  if (pending.kind === "delete") return "永久刪除這個待辦？";
  return "清空垃圾桶？";
}

function confirmMessage(pending: Pending): string {
  if (pending.kind === "restore") return `「${pending.todo.title}」會回到待辦清單。`;
  if (pending.kind === "delete") return `「${pending.todo.title}」刪除後無法復原。`;
  return "垃圾桶內所有待辦都會永久刪除，無法復原。";
}
