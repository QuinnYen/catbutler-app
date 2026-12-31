import type { Cost, TripColor, TripDay, TripInput, TripItem } from "@/schemas/trip-input";

/**
 * 給訪客看的旅程：由白名單投影產生，只複製公開欄位（新增欄位預設不會外洩）。
 * 預覽（P3a）與公開頁（P3c）共用，所以預覽看到的就是訪客看到的。
 */
export type PublicItem = Omit<TripItem, "id" | "bookingRef" | "hidden">;

export interface PublicDay {
  title: string;
  note: string;
  items: PublicItem[];
}

export interface PublicTrip {
  title: string;
  destination: string;
  summary: string;
  startDate: string | null;
  currency: string;
  color: TripColor;
  ownerHandle: string;
  showCosts: boolean;
  days: PublicDay[];
}

function toPublicItem(item: TripItem, showCosts: boolean): PublicItem {
  return {
    type: item.type,
    title: item.title,
    startTime: item.startTime,
    endTime: item.endTime,
    placeName: item.placeName,
    // 住宿的地址永不公開。
    address: item.type === "lodging" ? "" : item.address,
    mapsUrl: item.mapsUrl,
    from: item.from,
    to: item.to,
    nights: item.nights,
    note: item.note,
    url: item.url,
    cost: showCosts ? item.cost : null,
  };
}

function toPublicDay(day: TripDay, showCosts: boolean): PublicDay {
  return {
    title: day.title,
    note: day.note,
    items: day.items.filter((item) => !item.hidden).map((item) => toPublicItem(item, showCosts)),
  };
}

export function toPublicTrip(trip: TripInput, ownerHandle: string): PublicTrip {
  return {
    title: trip.title,
    destination: trip.destination,
    summary: trip.summary,
    startDate: trip.startDate,
    currency: trip.currency,
    color: trip.color,
    ownerHandle,
    showCosts: trip.showCosts,
    days: trip.days.map((day) => toPublicDay(day, trip.showCosts)),
  };
}

/** 各幣別分別加總（不換匯），依幣別代碼排序。 */
export function costTotals(trip: PublicTrip): Cost[] {
  const totals = new Map<string, number>();
  for (const day of trip.days) {
    for (const item of day.items) {
      if (item.cost) totals.set(item.cost.currency, (totals.get(item.cost.currency) ?? 0) + item.cost.amount);
    }
  }
  return [...totals.entries()].toSorted(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => ({ currency, amount }));
}
