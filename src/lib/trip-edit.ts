import { addDays, weekdayChar, weekdayOf } from "@/lib/daily-calc";
import type { ItemType, TripDay, TripItem } from "@/schemas/trip-input";

/** 行程編輯用的純函式：一律回傳新陣列，不改動輸入。 */

export function newItemId(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 8);
}

export function emptyDay(): TripDay {
  return { title: "", note: "", items: [] };
}

export function emptyItem(type: ItemType): TripItem {
  return {
    id: newItemId(),
    type,
    title: "",
    startTime: null,
    endTime: null,
    placeName: "",
    address: "",
    mapsUrl: "",
    from: "",
    to: "",
    nights: null,
    note: "",
    url: "",
    cost: null,
    bookingRef: "",
    hidden: false,
  };
}

export function itemCount(days: readonly TripDay[]): number {
  return days.reduce((sum, day) => sum + day.items.length, 0);
}

export interface ItemLocation {
  day: number;
  index: number;
  item: TripItem;
}

export function findItem(days: readonly TripDay[], itemId: string): ItemLocation | null {
  for (const [day, d] of days.entries()) {
    const index = d.items.findIndex((item) => item.id === itemId);
    const item = d.items[index];
    if (item) return { day, index, item };
  }
  return null;
}

function withItems(days: readonly TripDay[], dayIndex: number, items: TripItem[]): TripDay[] {
  return days.map((day, i) => (i === dayIndex ? { ...day, items } : day));
}

/** 加到指定天的指定位置（預設最後）。 */
export function addItem(days: readonly TripDay[], dayIndex: number, item: TripItem, position?: number): TripDay[] {
  const day = days[dayIndex];
  if (!day) return [...days];
  const items = [...day.items];
  items.splice(position ?? items.length, 0, item);
  return withItems(days, dayIndex, items);
}

/** 原地取代項目內容，位置不變。 */
export function replaceItem(days: readonly TripDay[], next: TripItem): TripDay[] {
  return days.map((day) => ({ ...day, items: day.items.map((item) => (item.id === next.id ? next : item)) }));
}

export function removeItem(days: readonly TripDay[], itemId: string): TripDay[] {
  return days.map((day) => ({ ...day, items: day.items.filter((item) => item.id !== itemId) }));
}

/** 搬到某天的某位置（位置以移除之後的陣列計算）。 */
export function moveItem(days: readonly TripDay[], itemId: string, toDay: number, toPosition?: number): TripDay[] {
  const found = findItem(days, itemId);
  if (!found || !days[toDay]) return [...days];
  return addItem(removeItem(days, itemId), toDay, found.item, toPosition);
}

/** 依 orderedIds 重排某一天的項目；id 對不上就維持原狀。 */
export function reorderDayItems(days: readonly TripDay[], dayIndex: number, orderedIds: readonly string[]): TripDay[] {
  const day = days[dayIndex];
  if (!day) return [...days];
  const byId = new Map(day.items.map((item) => [item.id, item]));
  const items = orderedIds.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  if (items.length !== day.items.length) return [...days];
  return withItems(days, dayIndex, items);
}

export function addDay(days: readonly TripDay[], position?: number): TripDay[] {
  const next = [...days];
  next.splice(position ?? next.length, 0, emptyDay());
  return next;
}

export function removeDay(days: readonly TripDay[], dayIndex: number): TripDay[] {
  return days.filter((_, i) => i !== dayIndex);
}

export function setDayText(days: readonly TripDay[], dayIndex: number, text: { title: string; note: string }): TripDay[] {
  return days.map((day, i) => (i === dayIndex ? { ...day, title: text.title, note: text.note } : day));
}

/** 第 dayIndex 天（0 起算）的日期；日期未定時為 null。 */
export function dayDate(startDate: string | null, dayIndex: number): string | null {
  return startDate === null ? null : addDays(startDate, dayIndex);
}

/** 「3/14 週日」；日期未定時為空字串。 */
export function dayDateLabel(startDate: string | null, dayIndex: number): string {
  const date = dayDate(startDate, dayIndex);
  if (date === null) return "";
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8))} 週${weekdayChar(weekdayOf(date))}`;
}

/** 「2027/3/14 – 3/16」；日期未定時為空字串。 */
export function tripDateRange(startDate: string | null, dayCount: number): string {
  if (startDate === null) return "";
  const end = addDays(startDate, dayCount - 1);
  const y = (d: string) => Number(d.slice(0, 4));
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  const start = `${y(startDate)}/${md(startDate)}`;
  if (dayCount === 1) return start;
  return `${start} – ${y(end) === y(startDate) ? "" : `${y(end)}/`}${md(end)}`;
}

/**
 * 把有開始時間的項目依時間由早到晚排序（時間相同維持原順序）。
 * 沒有時間的項目黏在它前面最近的一個有時間的項目後面一起移動；最前面沒有時間的維持在最前面。
 */
export function sortDayByTime(days: readonly TripDay[], dayIndex: number): TripDay[] {
  const day = days[dayIndex];
  if (!day) return [...days];
  const lead: TripItem[] = [];
  const groups: TripItem[][] = [];
  for (const item of day.items) {
    if (item.startTime !== null) groups.push([item]);
    else if (groups.length > 0) groups[groups.length - 1]?.push(item);
    else lead.push(item);
  }
  const sorted = groups.toSorted((a, b) => (a[0]?.startTime ?? "").localeCompare(b[0]?.startTime ?? ""));
  return withItems(days, dayIndex, [...lead, ...sorted.flat()]);
}
