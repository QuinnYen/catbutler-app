"use client";

import type { CSSProperties, ReactNode, Ref } from "react";
import { Heart } from "lucide-react";
import { repeatSummary } from "@/lib/todo-format";
import { dueLabel, type DueTone } from "@/lib/todo-view";
import type { Todo } from "@/schemas/todo";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "text-red-700",
  today: "",
  later: "",
};

interface TodoRowProps {
  todo: Todo;
  listName: string | undefined;
  today: string;
  onToggle: (todo: Todo) => void;
  onOpen: (todo: Todo) => void;
  onToggleImportant: (todo: Todo) => void;
  /** 右側的拖曳把手（手動排序時才有）。 */
  grip?: ReactNode;
  rowRef?: Ref<HTMLLIElement>;
  style?: CSSProperties;
  dragging?: boolean;
}

/** 一張待辦卡片。 */
export function TodoRow({ todo, listName, today, onToggle, onOpen, onToggleImportant, grip, rowRef, style, dragging = false }: TodoRowProps) {
  const due = todo.dueDate ? dueLabel(todo.dueDate, today, todo.done) : null;
  return (
    <li
      ref={rowRef}
      style={style}
      className={cn(cardClassName, `flex items-center !rounded-2xl !shadow-[3px_3px_0_var(--foreground)] ${
        dragging ? "relative z-10 !bg-lemon/40 !shadow-[7px_7px_0_var(--foreground)]" : ""
      }`)}
    >
      <button
        type="button"
        aria-label={todo.done ? "標為未完成" : "標為完成"}
        onClick={() => onToggle(todo)}
        className="flex size-11 shrink-0 items-center justify-center"
      >
        <span
          className={`size-5 rounded-md border-[3px] border-foreground ${todo.done ? "bg-mint" : "bg-white"}`}
        />
      </button>
      <button
        type="button"
        onClick={() => onOpen(todo)}
        className="min-h-11 min-w-0 flex-1 py-1.5 pr-3 text-left"
      >
        <span className={`flex items-center gap-2 font-bold ${todo.done ? "line-through opacity-50" : ""}`}>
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
            {todo.reminders.length > 0 ? <span className="opacity-75">提醒 {todo.reminders.length}</span> : null}
          </span>
        ) : null}
        {todo.location ? <span className="mt-0.5 block text-xs opacity-75">{todo.location}</span> : null}
      </button>
      <button
        type="button"
        aria-label={todo.important ? "取消重要" : "標為重要"}
        aria-pressed={todo.important}
        onClick={() => onToggleImportant(todo)}
        className={`flex size-11 shrink-0 items-center justify-center ${todo.important ? "text-pink-500" : ""}`}
      >
        <Heart size={20} fill={todo.important ? "currentColor" : "none"} />
      </button>
      {grip}
    </li>
  );
}
