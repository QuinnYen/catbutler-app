"use client";

import { useState, type FormEvent } from "react";
import { getDb } from "@/lib/firebase";
import { createList, deleteList, renameList } from "@/lib/todo-store";
import { LIST_NAME_MAX, listInputSchema, type TodoList } from "@/schemas/todo";

interface ListEditorProps {
  uid: string;
  /** null 代表新增清單。 */
  list: TodoList | null;
  /** 新增成功後帶回新清單的 id，用來切換到它。 */
  onDone: (createdId: string | null) => void;
}

export function ListEditor({ uid, list, onDone }: ListEditorProps) {
  const [name, setName] = useState(list?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = listInputSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    setBusy(true);
    try {
      if (list) {
        await renameList(getDb(), uid, list.id, parsed.data);
        onDone(null);
      } else {
        onDone(await createList(getDb(), uid, parsed.data));
      }
    } catch {
      setError("儲存失敗，請再試一次");
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!list) return;
    setError(null);
    setBusy(true);
    try {
      await deleteList(getDb(), uid, list.id);
      onDone(null);
    } catch {
      setError("刪除失敗，請再試一次");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 pb-2">
      <label className="block text-sm font-medium">
        清單名稱
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={LIST_NAME_MAX}
          className="mt-1 min-h-11 w-full rounded-xl border border-foreground/20 bg-transparent px-3"
        />
      </label>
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
          onClick={() => onDone(null)}
          className="min-h-11 rounded-xl border border-foreground/20 px-4 disabled:opacity-60"
        >
          取消
        </button>
      </div>
      {list ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={confirmDelete ? handleDelete : () => setConfirmDelete(true)}
            className="min-h-11 w-full rounded-xl border border-red-600/40 px-4 text-sm text-red-600 disabled:opacity-60"
          >
            {confirmDelete ? "確定刪除清單？再按一次" : "刪除清單"}
          </button>
          <p className="text-xs opacity-60">清單內的待辦不會被刪除，會移回收件匣。</p>
        </>
      ) : null}
    </form>
  );
}
