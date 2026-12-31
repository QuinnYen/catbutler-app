import { newItemId } from "@/lib/trip-edit";
import { tripInputSchema, type TripInput } from "@/schemas/trip-input";
import { readSharedTrip } from "@/server/shares";
import { insertTrip } from "@/server/trips";
import { ToolInputError } from "@/server/shared";

/**
 * 把分享頁上的旅程複製成自己的私人旅程。
 * 來源是「訪客看得到的內容」（readSharedTrip 的白名單輸出），所以隱藏項目、訂位代號、
 * 住宿地址、未顯示的費用都不會帶過來；項目 id 重新產生；不繼承任何分享設定。
 */
export async function copySharedTrip(uid: string, shareId: string): Promise<string> {
  const shared = await readSharedTrip(shareId);
  if (shared === null) throw new ToolInputError("這個旅程已消失在虛空，無法複製");
  const { trip } = shared;
  const input: TripInput = tripInputSchema.parse({
    title: trip.title,
    destination: trip.destination,
    summary: trip.summary,
    startDate: trip.startDate,
    currency: trip.currency,
    color: trip.color,
    showCosts: false,
    days: trip.days.map((day) => ({
      ...day,
      items: day.items.map((item) => ({ ...item, id: newItemId(), bookingRef: "", hidden: false })),
    })),
  });
  return insertTrip(uid, input, null);
}
