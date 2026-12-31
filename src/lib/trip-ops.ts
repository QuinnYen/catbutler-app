import {
  addDay,
  addItem,
  emptyItem,
  findItem,
  moveItem,
  newItemId,
  removeDay,
  removeItem,
  replaceItem,
  setDayText,
  sortDayByTime,
} from "@/lib/trip-edit";
import type { TripIssue } from "@/lib/trip-issues";
import { itemPatchSchema, type NewItemInput, type TripOp } from "@/schemas/mcp-trip";
import type { TripDay, TripInput, TripItem } from "@/schemas/trip-input";

/** 只保留有給值的欄位（undefined 代表沒傳；null 是有意義的「清除」）。 */
function defined<T extends Record<string, unknown>>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<T>;
}

/** 由工具輸入建出完整項目（id 由伺服器產生、其餘欄位用預設值）；尚未驗證。 */
export function newItemFromInput(input: NewItemInput): TripItem {
  return { ...emptyItem(input.type), ...defined(input), id: newItemId() };
}

export interface ApplyResult {
  trip: TripInput;
  /** 操作本身的問題（找不到、位置超出範圍…）；有任何一筆就不該寫入。 */
  issues: TripIssue[];
}

const issue = (index: number, field: string, code: string, message: string, hint?: string): TripIssue => ({
  path: `ops[${index}].${field}`,
  code,
  message,
  ...(hint === undefined ? {} : { hint }),
});

function checkDay(days: readonly TripDay[], index: number, value: number, field = "day"): TripIssue | null {
  if (Number.isInteger(value) && value >= 1 && value <= days.length) return null;
  return issue(index, field, "day_out_of_range", `沒有第 ${value} 天（目前共 ${days.length} 天）`, "day 以 1 起算");
}

function checkPosition(index: number, position: number | undefined, max: number): TripIssue | null {
  if (position === undefined || (Number.isInteger(position) && position >= 1 && position <= max)) return null;
  return issue(index, "position", "position_out_of_range", `position 必須在 1 到 ${max} 之間`, "position 以 1 起算");
}

function notFound(index: number, itemId: string): TripIssue {
  return issue(index, "itemId", "item_not_found", `找不到項目 ${itemId}`, "項目 id 要用 get_trip 回傳的值；前面的操作可能已經移除它");
}

/**
 * 依序套用操作（純函式）。失敗的操作不生效、其餘照常套用，所有問題一起回報；
 * 套用後的整份旅程由呼叫端用 tripInputSchema 驗證。
 */
export function applyTripOps(start: TripInput, ops: readonly TripOp[]): ApplyResult {
  let trip = start;
  const issues: TripIssue[] = [];
  const setDays = (days: TripDay[]) => {
    trip = { ...trip, days };
  };

  for (const [i, op] of ops.entries()) {
    const days = trip.days;
    switch (op.op) {
      case "set_trip": {
        const { title, destination, summary, startDate, currency, color } = op;
        trip = { ...trip, ...defined({ title, destination, summary, startDate, currency, color }) };
        break;
      }
      case "add_day": {
        const position = op.day ?? days.length + 1;
        if (!Number.isInteger(position) || position < 1 || position > days.length + 1) {
          issues.push(issue(i, "day", "day_out_of_range", `插入位置必須在 1 到 ${days.length + 1} 之間`, "day 以 1 起算"));
          break;
        }
        const added = addDay(days, position - 1);
        const day = added[position - 1];
        setDays(day ? setDayText(added, position - 1, { title: op.title ?? "", note: op.note ?? "" }) : added);
        break;
      }
      case "remove_day": {
        const bad = checkDay(days, i, op.day);
        if (bad) issues.push(bad);
        else if (days.length === 1) issues.push(issue(i, "day", "last_day", "旅程至少要保留一天"));
        else if ((days[op.day - 1]?.items.length ?? 0) > 0 && op.confirmRemoveItems !== true) {
          issues.push(issue(i, "confirmRemoveItems", "confirm_required", `第 ${op.day} 天還有項目，刪除會一併移除`, "確定要刪除請加上 confirmRemoveItems: true"));
        } else setDays(removeDay(days, op.day - 1));
        break;
      }
      case "set_day": {
        const bad = checkDay(days, i, op.day);
        const current = days[op.day - 1];
        if (bad || !current) {
          if (bad) issues.push(bad);
          break;
        }
        setDays(setDayText(days, op.day - 1, { title: op.title ?? current.title, note: op.note ?? current.note }));
        break;
      }
      case "add_item": {
        const bad = checkDay(days, i, op.day) ?? checkPosition(i, op.position, (days[op.day - 1]?.items.length ?? 0) + 1);
        if (bad) issues.push(bad);
        else setDays(addItem(days, op.day - 1, newItemFromInput(op.item), op.position === undefined ? undefined : op.position - 1));
        break;
      }
      case "update_item": {
        const found = findItem(days, op.itemId);
        if (!found) {
          issues.push(notFound(i, op.itemId));
          break;
        }
        // itemPatchSchema 會丟掉 op 與 itemId，只留下要改的欄位。
        setDays(replaceItem(days, { ...found.item, ...defined(itemPatchSchema.parse(op)) }));
        break;
      }
      case "move_item": {
        const found = findItem(days, op.itemId);
        if (!found) {
          issues.push(notFound(i, op.itemId));
          break;
        }
        const targetCount = (days[op.day - 1]?.items.length ?? 0) - (found.day === op.day - 1 ? 1 : 0);
        const bad = checkDay(days, i, op.day) ?? checkPosition(i, op.position, targetCount + 1);
        if (bad) issues.push(bad);
        else setDays(moveItem(days, op.itemId, op.day - 1, op.position === undefined ? undefined : op.position - 1));
        break;
      }
      case "remove_item": {
        if (!findItem(days, op.itemId)) issues.push(notFound(i, op.itemId));
        else setDays(removeItem(days, op.itemId));
        break;
      }
      case "sort_day": {
        const bad = checkDay(days, i, op.day);
        if (bad) issues.push(bad);
        else setDays(sortDayByTime(days, op.day - 1));
        break;
      }
    }
  }
  return { trip, issues };
}
