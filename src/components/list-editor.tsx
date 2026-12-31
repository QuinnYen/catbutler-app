"use client";

import { useState, type FormEvent } from "react";
import { DialogBody, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { getDb } from "@/lib/firebase";
import { createList, deleteList, renameList } from "@/lib/todo-store";
import type { TodoList } from "@/schemas/todo";
import { LIST_NAME_MAX, listInputSchema } from "@/schemas/todo-input";

interface ListEditorProps {
  uid: string;
  /** null 代表新增清單。 */
  list: TodoList | null;
  /** 新增成功後帶回新清單的 id，用來切換到它。 */
  onDone: (createdId: string | null) => void;
  /** 儲存或刪除被伺服器拒絕時（彈窗已關閉）用來提示。 */
  onFail: (message: string) => void;
}

export function ListEditor({ uid, list, onDone, onFail }: ListEditorProps) {
  const [name, setName] = useState(list?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = listInputSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    if (list) {
      renameList(getDb(), uid, list.id, parsed.data).catch(() =>
        onFail("儲存失敗，已還原，請再試一次"),
      );
      onDone(null);
    } else {
      const { id, written } = createList(getDb(), uid, parsed.data);
      written.catch(() => onFail("儲存失敗，已還原，請再試一次"));
      onDone(id);
    }
  }

  function handleDelete() {
    if (!list) return;
    deleteList(getDb(), uid, list.id).catch(() => onFail("刪除失敗，已還原，請再試一次"));
    onDone(null);
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <DialogHeader title={list ? "編輯分類" : "新增分類"} onClose={() => onDone(null)} />
      <DialogBody>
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
      </DialogBody>
      <DialogFooter>
        {list ? (
          <button
            type="button"
            onClick={confirmDelete ? handleDelete : () => setConfirmDelete(true)}
            className={`min-h-11 rounded-xl px-2 text-sm font-black ${
              confirmDelete ? "bg-red-700 text-white" : "text-red-700"
            }`}
          >
            {confirmDelete ? "確定刪除？" : "刪除"}
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" onClick={() => onDone(null)} className="neo-btn">
          取消
        </button>
        <button
          type="submit"
          className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]"
        >
          儲存
        </button>
      </DialogFooter>
    </form>
  );
}
