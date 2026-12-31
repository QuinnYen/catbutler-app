"use client";

import { useState, type FormEvent } from "react";
import { Heart } from "lucide-react";
import { DialogBody, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { TodoReminderForm } from "@/components/todo-reminder-form";
import { TodoRepeatForm } from "@/components/todo-repeat-form";
import { getDb } from "@/lib/firebase";
import { remindersSummary, repeatSummary } from "@/lib/todo-format";
import { createTodo, trashTodo, updateTodo } from "@/lib/todo-store";
import type { Todo, TodoList } from "@/schemas/todo";
import { type Reminder, type Repeat, TODO_LOCATION_MAX, TODO_NOTE_MAX, TODO_TITLE_MAX, todoInputSchema } from "@/schemas/todo-input";

/** 新增時的起始值：日期一律今天，分類跟著目前選的分類篩選。 */
export interface TodoDefaults {
  dueDate: string;
  listId: string | null;
}

interface TodoEditorProps {
  uid: string;
  /** null 代表新增。 */
  todo: Todo | null;
  defaults: TodoDefaults;
  lists: readonly TodoList[];
  onDone: () => void;
  /** 儲存或刪除被伺服器拒絕時（彈窗已關閉）用來提示。 */
  onFail: (message: string) => void;
}

type EditorView = "main" | "repeat" | "reminders";

const labelClass = "mb-1 block text-xs font-bold";
const summaryRowClass =
  "flex min-h-11 w-full items-center gap-2 rounded-2xl border-[3px] border-foreground bg-white px-3 text-left hover:bg-lilac/30";
const chipClass =
  "block cursor-pointer rounded-full border-[3px] border-foreground bg-white px-3 py-1 text-sm font-bold peer-checked:bg-mint peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2";

export function TodoEditor({ uid, todo, defaults, lists, onDone, onFail }: TodoEditorProps) {
  const [view, setView] = useState<EditorView>("main");
  const [title, setTitle] = useState(todo?.title ?? "");
  const [note, setNote] = useState(todo?.note ?? "");
  const [dueDate, setDueDate] = useState<string | null>(todo ? todo.dueDate : defaults.dueDate);
  const [dueTime, setDueTime] = useState<string | null>(todo?.dueTime ?? null);
  const [location, setLocation] = useState(todo?.location ?? "");
  const [listId, setListId] = useState<string | null>(todo ? todo.listId : defaults.listId);
  const [repeat, setRepeat] = useState<Repeat | null>(todo?.repeat ?? null);
  const [reminders, setReminders] = useState<Reminder[]>(todo?.reminders ?? []);
  const [important, setImportant] = useState(todo?.important ?? false);
  const [error, setError] = useState<string | null>(null);

  function changeDueDate(next: string | null) {
    setDueDate(next);
    if (next === null) {
      setDueTime(null);
      setRepeat(null);
      setReminders([]);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
      important,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    const write = todo
      ? updateTodo(getDb(), uid, todo.id, parsed.data)
      : createTodo(getDb(), uid, parsed.data);
    write.catch(() => onFail("儲存失敗，已還原，請再試一次"));
    onDone();
  }

  function handleDelete() {
    if (!todo) return;
    trashTodo(getDb(), uid, todo.id).catch(() => onFail("刪除失敗，已還原，請再試一次"));
    onDone();
  }

  if (view !== "main") {
    return (
      <>
        <DialogHeader
          title={view === "repeat" ? "重複" : "提醒"}
          onBack={() => setView("main")}
        />
        <DialogBody>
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
        </DialogBody>
        <DialogFooter>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setView("main")}
            className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]"
          >
            完成
          </button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <DialogHeader
        title={todo ? "編輯待辦" : "新增待辦"}
        onClose={onDone}
        actions={
          <button
            type="button"
            aria-label={important ? "取消重要" : "標為重要"}
            aria-pressed={important}
            onClick={() => setImportant(!important)}
            className={`flex size-9 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground ${
              important ? "bg-pink-200 text-pink-500" : "bg-white"
            }`}
          >
            <Heart size={18} fill={important ? "currentColor" : "none"} />
          </button>
        }
      />
      <DialogBody>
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
      </DialogBody>
      <DialogFooter>
        {todo ? (
          <button
            type="button"
            onClick={handleDelete}
            className="min-h-11 rounded-xl px-2 text-sm font-black text-red-700"
          >
            刪除
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" onClick={onDone} className="neo-btn">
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
