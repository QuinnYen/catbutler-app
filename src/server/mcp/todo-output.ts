import { NOTE_PREVIEW_CHARS, type TodoDetail, type TodoSummary } from "@/schemas/mcp";
import type { ServerTodo } from "@/server/todos";

function iso(timestamp: { toMillis(): number }): string {
  return new Date(timestamp.toMillis()).toISOString();
}

/** 到期自動永久刪除的時間已過，只是 TTL 還沒清掉：視同已不存在。 */
export function isInTrash(todo: ServerTodo, nowMs: number): boolean {
  return todo.purgeAt !== null && todo.purgeAt.toMillis() > nowMs;
}

export function toSummary(todo: ServerTodo, listNames: ReadonlyMap<string, string>, nowMs: number): TodoSummary {
  const inTrash = isInTrash(todo, nowMs);
  return {
    id: todo.id,
    title: todo.title,
    notePreview: todo.note.length > NOTE_PREVIEW_CHARS ? `${todo.note.slice(0, NOTE_PREVIEW_CHARS)}…` : todo.note,
    dueDate: todo.dueDate,
    dueTime: todo.dueTime,
    location: todo.location,
    repeat: todo.repeat,
    reminders: todo.reminders,
    listId: todo.listId,
    important: todo.important,
    listName: todo.listId === null ? null : (listNames.get(todo.listId) ?? null),
    done: todo.done,
    doneAt: todo.doneAt === null ? null : iso(todo.doneAt),
    createdAt: iso(todo.createdAt),
    updatedAt: iso(todo.updatedAt),
    inTrash,
    trashExpiresAt: inTrash && todo.purgeAt !== null ? iso(todo.purgeAt) : null,
  };
}

export function toDetail(todo: ServerTodo, listNames: ReadonlyMap<string, string>, nowMs: number): TodoDetail {
  const { notePreview, ...rest } = toSummary(todo, listNames, nowMs);
  void notePreview;
  return { ...rest, note: todo.note };
}
