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
import { DailyRow } from "@/components/daily-row";
import { GripVertical } from "lucide-react";
import type { Daily } from "@/schemas/daily";

interface SortableRowProps {
  daily: Daily;
  doneDates: ReadonlySet<string>;
  today: string;
  onOpen: (daily: Daily) => void;
}

function SortableRow({ daily, doneDates, today, onOpen }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: daily.id });
  return (
    <DailyRow
      daily={daily}
      doneDates={doneDates}
      today={today}
      onOpen={onOpen}
      rowRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      dragging={isDragging}
      grip={
        <button
          type="button"
          ref={setActivatorNodeRef}
          aria-label={`拖曳排序：${daily.title}`}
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

interface SortableDailyListProps {
  dailies: readonly Daily[];
  doneDatesOf: (dailyId: string) => ReadonlySet<string>;
  today: string;
  onOpen: (daily: Daily) => void;
  /** 拖曳結束，傳回新的 id 順序。 */
  onReorder: (orderedIds: string[]) => void;
}

/** 整理順序用的列表：按住右側三槓拖曳（鍵盤：聚焦把手，空白鍵拾起，方向鍵移動）。 */
export function SortableDailyList({ dailies, doneDatesOf, today, onOpen, onReorder }: SortableDailyListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = dailies.map((daily) => daily.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={dailies.map((daily) => daily.id)} strategy={verticalListSortingStrategy}>
        <ul className="mt-3 grid gap-2.5">
          {dailies.map((daily) => (
            <SortableRow key={daily.id} daily={daily} doneDates={doneDatesOf(daily.id)} today={today} onOpen={onOpen} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
