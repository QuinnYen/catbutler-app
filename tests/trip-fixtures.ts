import { emptyItem } from "@/lib/trip-edit";
import type { TripInput, TripItem } from "@/schemas/trip-input";

export function item(overrides: Partial<TripItem> = {}): TripItem {
  return { ...emptyItem("sight"), title: "伏見稻荷大社", ...overrides };
}

export function trip(overrides: Partial<TripInput> = {}): TripInput {
  return {
    title: "京都三天兩夜",
    destination: "京都",
    summary: "第一次去京都",
    startDate: "2027-03-14",
    currency: "TWD",
    color: "mint",
    showCosts: false,
    days: [
      {
        title: "抵達京都",
        note: "",
        items: [
          item({ id: "aaaaaaa1", type: "transport", title: "HARUKA 到京都", startTime: "13:00", from: "關西機場", to: "京都" }),
          item({
            id: "aaaaaaa2",
            type: "lodging",
            title: "京都駅前飯店",
            nights: 2,
            address: "SECRET-ADDRESS",
            bookingRef: "SECRET-BOOKING",
            cost: { amount: 24000, currency: "JPY" },
          }),
          item({ id: "aaaaaaa3", type: "other", title: "私下碰面", hidden: true, note: "SECRET-HIDDEN" }),
        ],
      },
      { title: "", note: "", items: [item({ id: "bbbbbbb1", address: "伏見區", cost: { amount: 400, currency: "JPY" } })] },
    ],
    ...overrides,
  };
}
