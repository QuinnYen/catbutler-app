import type { TripWarning } from "@/lib/trip-issues";
import { itemCount } from "@/lib/trip-edit";
import type { TripInput } from "@/schemas/trip-input";

const MAX_WARNINGS = 20;

/**
 * 寫入成功後回報的提醒（不擋寫入）：資料合法，但很可能不是使用者要的。
 * 讓 Claude 轉告使用者，或用 edit_trip 修正。
 */
export function tripWarnings(trip: TripInput): TripWarning[] {
  const out: TripWarning[] = [];
  if (trip.startDate === null) {
    out.push({ path: "trip", code: "no_start_date", message: "沒有 startDate，畫面會顯示「第 N 天」而不是日期" });
  }
  if (itemCount(trip.days) > 0 && trip.days.every((day) => day.items.every((item) => item.startTime === null))) {
    out.push({ path: "trip", code: "no_times", message: "所有項目都沒有時間" });
  }
  const currencies = new Set<string>();
  for (const [d, day] of trip.days.entries()) {
    if (day.items.length === 0) out.push({ path: `days[${d}]`, code: "empty_day", message: `第 ${d + 1} 天沒有任何項目` });
    let lastTime: string | null = null;
    let ordered = true;
    const titles = new Set<string>();
    for (const [i, item] of day.items.entries()) {
      const path = `days[${d}].items[${i}]`;
      if (item.startTime !== null) {
        if (lastTime !== null && item.startTime < lastTime) ordered = false;
        lastTime = item.startTime;
      }
      if (item.startTime !== null && item.endTime !== null && item.endTime < item.startTime) {
        out.push({ path, code: "end_before_start", message: "結束時間早於開始時間（視為跨午夜；若不是請修正）" });
      }
      if (item.type === "lodging" && item.nights === null) {
        out.push({ path, code: "lodging_without_nights", message: "住宿沒有填 nights（住幾晚）" });
      }
      const key = item.title.toLowerCase();
      if (titles.has(key)) out.push({ path, code: "duplicate_title", message: `同一天出現相同名稱的項目：${item.title}` });
      titles.add(key);
      if (item.cost !== null && item.cost.currency !== trip.currency) currencies.add(item.cost.currency);
    }
    if (!ordered) out.push({ path: `days[${d}]`, code: "time_order", message: `第 ${d + 1} 天的項目時間不是由早到晚（可用 sort_day 排序）` });
  }
  if (currencies.size > 0) {
    out.push({
      path: "trip",
      code: "mixed_currency",
      message: `費用含與預設幣別（${trip.currency}）不同的幣別：${[...currencies].toSorted().join("、")}；各幣別分別加總，不換匯`,
    });
  }
  return out.slice(0, MAX_WARNINGS);
}
