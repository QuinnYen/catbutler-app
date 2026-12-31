"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { TodoRow } from "@/components/todo-row";
import type { Todo } from "@/schemas/todo";

interface RowActions {
  listNames: ReadonlyMap<string, string>;
  today: string;
  onToggle: (todo: Todo) => void;
  onOpen: (todo: Todo) => void;
  onToggleImportant: (todo: Todo) => void;
}

interface SortableRowProps extends RowActions {
  todo: Todo;
}

function SortableRow({ todo, listNames, today, onToggle, onOpen, onToggleImportant }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: todo.id });
  return (
    <TodoRow
      todo={todo}
      listName={todo.listId ? listNames.get(todo.listId) : undefined}
      today={today}
      onToggle={onToggle}
      onOpen={onOpen}
      onToggleImportant={onToggleImportant}
      rowRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      dragging={isDragging}
      grip={
        <button
          type="button"
          ref={setActivatorNodeRef}
          aria-label={`拖曳排序：${todo.title}`}
          // touch-action: none 讓手機上按住把手才拖，不會變成捲動頁面
          className="flex min-h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center self-stretch border-l-2 border-dashed border-foreground"
          {...attributes}
          {...listeners}
        >
          <GripVertical size={20} />
        </button>
      }
    />
  );
}

interface SortableTodoListProps extends RowActions {
  todos: readonly Todo[];
  /** 拖曳結束，傳回新的 id 順序。 */
  onReorder: (orderedIds: string[]) => void;
}

/** 手動排序的待辦列表：手機與桌機共用，按住右側三槓拖曳（鍵盤：聚焦把手，空白鍵拾起，方向鍵移動）。 */
export function SortableTodoList({ todos, onReorder, ...actions }: SortableTodoListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = todos.map((todo) => todo.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={todos.map((todo) => todo.id)} strategy={verticalListSortingStrategy}>
        <ul className="mt-3 grid gap-2.5">
          {todos.map((todo) => (
            <SortableRow key={todo.id} todo={todo} {...actions} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
