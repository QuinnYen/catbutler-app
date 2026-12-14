"use client";

import { useState, type FormEvent } from "react";
import { getDb } from "@/lib/firebase";
import { deleteTodo, updateTodo } from "@/lib/todo-store";
import {
  TODO_NOTE_MAX,
  TODO_TITLE_MAX,
  todoInputSchema,
  type Todo,
  type TodoList,
} from "@/schemas/todo";

interface TodoEditorProps {
  uid: string;
  todo: Todo;
  lists: readonly TodoList[];
  onDone: () => void;
}

const fieldClass = "min-h-11 w-full rounded-xl border border-foreground/20 bg-transparent px-3";

export function TodoEditor({ uid, todo, lists, onDone }: TodoEditorProps) {
  const [title, setTitle] = useState(todo.title);
  const [note, setNote] = useState(todo.note);
  const [dueDate, setDueDate] = useState(todo.dueDate ?? "");
  const [listId, setListId] = useState(todo.listId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = todoInputSchema.safeParse({
      title,
      note,
      dueDate: dueDate === "" ? null : dueDate,
      listId: listId === "" ? null : listId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    setBusy(true);
    try {
      await updateTodo(getDb(), uid, todo.id, parsed.data);
      onDone();
    } catch {
      setError("儲存失敗，請再試一次");
      setBusy(false);
    }
  }

  async function handleDelete() {
    setError(null);
    setBusy(true);
    try {
      await deleteTodo(getDb(), uid, todo.id);
      onDone();
    } catch {
      setError("刪除失敗，請再試一次");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pb-2">
      <label className="block text-sm font-medium">
        標題
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TODO_TITLE_MAX}
          className={`${fieldClass} mt-1`}
        />
      </label>
      <label className="block text-sm font-medium">
        備註
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={TODO_NOTE_MAX}
          rows={3}
          className={`${fieldClass} mt-1 py-2`}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">
          到期日
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className={`${fieldClass} mt-1`}
          />
        </label>
        <label className="block text-sm font-medium">
          清單
          <select
            value={listId}
            onChange={(e) => setListId(e.target.value)}
            className={`${fieldClass} mt-1`}
          >
            <option value="">收件匣</option>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 flex-1 rounded-xl bg-brand px-4 font-medium text-white disabled:opacity-60"
        >
          儲存
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDone}
          className="min-h-11 rounded-xl border border-foreground/20 px-4 disabled:opacity-60"
        >
          取消
        </button>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={confirmDelete ? handleDelete : () => setConfirmDelete(true)}
        className="min-h-11 w-full rounded-xl border border-red-600/40 px-4 text-sm text-red-600 disabled:opacity-60"
      >
        {confirmDelete ? "確定刪除這個待辦？再按一次" : "刪除待辦"}
      </button>
    </form>
  );
}
