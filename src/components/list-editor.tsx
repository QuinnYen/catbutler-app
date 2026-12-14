"use client";

import { useState, type FormEvent } from "react";
import { SheetBody, SheetFooter, SheetHeader } from "@/components/sheet";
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
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <SheetHeader title={list ? "編輯分類" : "新增分類"} onClose={() => onDone(null)} />
      <SheetBody>
        <label className="block">
          <span className="mb-1 block text-xs font-bold">分類名稱</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIST_NAME_MAX}
            className="neo-field"
          />
        </label>
        {error ? <p className="text-sm font-bold text-red-700">{error}</p> : null}
        {list ? <p className="text-xs opacity-70">分類內的待辦不會被刪除，會移回未分類。</p> : null}
      </SheetBody>
      <SheetFooter>
        {list ? (
          <button
            type="button"
            disabled={busy}
            onClick={confirmDelete ? handleDelete : () => setConfirmDelete(true)}
            className={`min-h-11 rounded-xl px-2 text-sm font-black disabled:opacity-60 ${
              confirmDelete ? "bg-red-700 text-white" : "text-red-700"
            }`}
          >
            {confirmDelete ? "確定刪除？" : "刪除"}
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" disabled={busy} onClick={() => onDone(null)} className="neo-btn disabled:opacity-60">
          取消
        </button>
        <button
          type="submit"
          disabled={busy}
          className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)] disabled:opacity-60"
        >
          儲存
        </button>
      </SheetFooter>
    </form>
  );
}
