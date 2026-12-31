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
import { TYPE_TAG, formatCost } from "@/components/trip-view";
import { ITEM_TYPE_LABELS, type TripItem } from "@/schemas/trip-input";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

function SortableRow({ item, onOpen }: { item: TripItem; onOpen: (item: TripItem) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const time = item.startTime === null ? "" : item.endTime === null ? item.startTime : `${item.startTime}–${item.endTime}`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(cardClassName, `flex items-stretch overflow-hidden !rounded-2xl !shadow-[3px_3px_0_var(--foreground)] ${
        item.hidden ? "border-dashed opacity-70" : ""
      } ${isDragging ? "relative z-10 opacity-80" : ""}`)}
    >
      <button type="button" onClick={() => onOpen(item)} className="min-h-14 min-w-0 flex-1 px-3 py-2 text-left">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-full border-2 border-foreground px-2 text-xs font-black ${TYPE_TAG[item.type]}`}>
            {ITEM_TYPE_LABELS[item.type]}
          </span>
          {time !== "" ? <span className="text-xs font-black">{time}</span> : null}
          {item.hidden ? <span className="rounded-full border-2 border-dashed border-foreground bg-lemon px-2 text-xs font-black">不公開</span> : null}
        </span>
        <span className="block break-words font-black">{item.title}</span>
        {item.placeName !== "" ? <span className="block break-words text-sm">{item.placeName}</span> : null}
        {item.cost !== null ? <span className="block text-sm font-bold">{formatCost(item.cost)}</span> : null}
      </button>
      <button
        type="button"
        ref={setActivatorNodeRef}
        aria-label={`拖曳排序：${item.title}`}
        className="flex min-h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center border-l-2 border-dashed border-foreground"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={20} />
      </button>
    </li>
  );
}

interface SortableTripItemsProps {
  items: readonly TripItem[];
  onOpen: (item: TripItem) => void;
  /** 拖曳結束，傳回新的 id 順序。 */
  onReorder: (orderedIds: string[]) => void;
}

/** 一天的項目列表：按住右側三槓拖曳（鍵盤：聚焦把手，空白鍵拾起，方向鍵移動）。 */
export function SortableTripItems({ items, onOpen, onReorder }: SortableTripItemsProps) {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const ids = items.map((item) => item.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <ul className="mt-3 grid gap-2.5">
          {items.map((item) => (
            <SortableRow key={item.id} item={item} onOpen={onOpen} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
