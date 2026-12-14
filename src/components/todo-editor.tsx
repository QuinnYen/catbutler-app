"use client";

import { useState, type FormEvent } from "react";
import { SheetBody, SheetFooter, SheetHeader } from "@/components/sheet";
import { TodoReminderForm } from "@/components/todo-reminder-form";
import { TodoRepeatForm } from "@/components/todo-repeat-form";
import { getDb } from "@/lib/firebase";
import { remindersSummary, repeatSummary } from "@/lib/todo-format";
import { createTodo, deleteTodo, updateTodo } from "@/lib/todo-store";
import {
  TODO_LOCATION_MAX,
  TODO_NOTE_MAX,
  TODO_TITLE_MAX,
  todoInputSchema,
  type Reminder,
  type Repeat,
  type Todo,
  type TodoList,
} from "@/schemas/todo";

/** 新增時的起始值（例如在「今天」檢視新增，日期預設今天）。 */
export interface TodoDefaults {
  dueDate: string | null;
  listId: string | null;
}

interface TodoEditorProps {
  uid: string;
  /** null 代表新增。 */
  todo: Todo | null;
  defaults: TodoDefaults;
  lists: readonly TodoList[];
  onDone: () => void;
}

type EditorView = "main" | "repeat" | "reminders";

const labelClass = "mb-1 block text-xs font-bold";
const summaryRowClass =
  "flex min-h-11 w-full items-center gap-2 rounded-2xl border-[3px] border-foreground bg-white px-3 text-left hover:bg-lilac/30";
const chipClass =
  "block cursor-pointer rounded-full border-[3px] border-foreground bg-white px-3 py-1 text-sm font-bold peer-checked:bg-mint peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2";

export function TodoEditor({ uid, todo, defaults, lists, onDone }: TodoEditorProps) {
  const [view, setView] = useState<EditorView>("main");
  const [title, setTitle] = useState(todo?.title ?? "");
  const [note, setNote] = useState(todo?.note ?? "");
  const [dueDate, setDueDate] = useState<string | null>(todo ? todo.dueDate : defaults.dueDate);
  const [dueTime, setDueTime] = useState<string | null>(todo?.dueTime ?? null);
  const [location, setLocation] = useState(todo?.location ?? "");
  const [listId, setListId] = useState<string | null>(todo ? todo.listId : defaults.listId);
  const [repeat, setRepeat] = useState<Repeat | null>(todo?.repeat ?? null);
  const [reminders, setReminders] = useState<Reminder[]>(todo?.reminders ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function changeDueDate(next: string | null) {
    setDueDate(next);
    if (next === null) {
      setDueTime(null);
      setRepeat(null);
      setReminders([]);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = todoInputSchema.safeParse({
      title,
      note,
      dueDate,
      dueTime,
      location,
      repeat,
      reminders,
      listId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    setBusy(true);
    try {
      if (todo) await updateTodo(getDb(), uid, todo.id, parsed.data);
      else await createTodo(getDb(), uid, parsed.data);
      onDone();
    } catch {
      setError("儲存失敗，請再試一次");
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!todo) return;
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

  if (view !== "main") {
    return (
      <>
        <SheetHeader
          title={view === "repeat" ? "重複" : "提醒"}
          onBack={() => setView("main")}
        />
        <SheetBody>
          {view === "repeat" ? (
            <TodoRepeatForm value={repeat} dueDate={dueDate} onChange={setRepeat} />
          ) : (
            <TodoReminderForm
              value={reminders}
              dueDate={dueDate}
              dueTime={dueTime}
              onChange={setReminders}
            />
          )}
        </SheetBody>
        <SheetFooter>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setView("main")}
            className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]"
          >
            完成
          </button>
        </SheetFooter>
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <SheetHeader title={todo ? "編輯待辦" : "新增待辦"} onClose={onDone} />
      <SheetBody>
        <label className="block">
          <span className={labelClass}>標題</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={TODO_TITLE_MAX}
            placeholder="要做什麼？"
            className="neo-field"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelClass}>日期</span>
            <input
              type="date"
              value={dueDate ?? ""}
              onChange={(e) => changeDueDate(e.target.value === "" ? null : e.target.value)}
              className="neo-field"
            />
          </label>
          <label className="block">
            <span className={labelClass}>時間</span>
            <input
              type="time"
              value={dueTime ?? ""}
              disabled={dueDate === null}
              onChange={(e) => setDueTime(e.target.value === "" ? null : e.target.value)}
              className="neo-field disabled:opacity-50"
            />
          </label>
        </div>

        <button type="button" onClick={() => setView("repeat")} className={summaryRowClass}>
          <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs font-black">
            重複
          </span>
          <span className="min-w-0 flex-1 text-sm font-bold">{repeatSummary(repeat, dueDate)}</span>
          <span aria-hidden="true" className="text-xl font-black">›</span>
        </button>
        <button type="button" onClick={() => setView("reminders")} className={summaryRowClass}>
          <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs font-black">
            提醒
          </span>
          <span className="min-w-0 flex-1 text-sm font-bold">{remindersSummary(reminders)}</span>
          <span aria-hidden="true" className="text-xl font-black">›</span>
        </button>

        <label className="block">
          <span className={labelClass}>地點</span>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={TODO_LOCATION_MAX}
            placeholder="例如：公司、台大動物醫院"
            className="neo-field"
          />
        </label>

        <div role="radiogroup" aria-label="分類">
          <span className={labelClass}>分類</span>
          <div className="flex flex-wrap gap-1.5">
            {[{ id: null, name: "未分類" }, ...lists.map((l) => ({ id: l.id, name: l.name }))].map((option) => (
              <label key={option.id ?? "none"} className="relative">
                <input
                  type="radio"
                  name="todo-list"
                  className="peer sr-only"
                  checked={listId === option.id}
                  onChange={() => setListId(option.id)}
                />
                <span className={chipClass}>{option.name}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="block">
          <span className={labelClass}>備註</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={TODO_NOTE_MAX}
            rows={2}
            className="neo-field py-1.5"
          />
        </label>
        {error ? <p className="text-sm font-bold text-red-700">{error}</p> : null}
      </SheetBody>
      <SheetFooter>
        {todo ? (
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
        <button type="button" disabled={busy} onClick={onDone} className="neo-btn disabled:opacity-60">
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
