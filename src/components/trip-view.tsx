import { dayDateLabel, tripDateRange } from "@/lib/trip-edit";
import { costTotals, type PublicItem, type PublicTrip } from "@/lib/trip-public";
import { ITEM_TYPE_LABELS, type Cost, type ItemType, type TripColor } from "@/schemas/trip-input";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cardClassName } from "@/components/ui/card";

export const TRIP_COLOR_CLASS: Readonly<Record<TripColor, string>> = {
  mint: "bg-mint",
  lemon: "bg-lemon",
  lilac: "bg-lilac",
  salmon: "bg-salmon",
  coral: "bg-brand",
};

const TYPE_BAR: Readonly<Record<ItemType, string>> = {
  sight: "border-l-mint",
  food: "border-l-salmon",
  transport: "border-l-lilac",
  lodging: "border-l-lemon",
  activity: "border-l-brand",
  other: "border-l-white",
};

export const TYPE_TAG: Readonly<Record<ItemType, string>> = {
  sight: "bg-mint",
  food: "bg-salmon",
  transport: "bg-lilac",
  lodging: "bg-lemon",
  activity: "bg-brand",
  other: "bg-white",
};

export function formatCost(cost: Cost): string {
  return new Intl.NumberFormat("zh-TW", { style: "currency", currency: cost.currency, maximumFractionDigits: 0 }).format(cost.amount);
}

const LINK_REL = "noopener noreferrer nofollow ugc";

function ItemCard({ item }: { item: PublicItem }) {
  const place = [item.placeName, item.address].filter((part) => part !== "").join("　");
  const time = item.startTime === null ? null : item.endTime === null ? item.startTime : `${item.startTime}–${item.endTime}`;
  return (
    <li className="flex gap-2">
      <p className="w-14 shrink-0 pt-2 text-right text-sm font-black">{time}</p>
      <div className={cn(cardClassName, `min-w-0 flex-1 !rounded-2xl border-l-[10px] px-3 py-2 !shadow-[3px_3px_0_var(--foreground)] ${TYPE_BAR[item.type]}`)}>
        <p className="break-words">
          <span className={`mr-1.5 inline-block rounded-full border-2 border-foreground px-2 text-xs font-black ${TYPE_TAG[item.type]}`}>
            {ITEM_TYPE_LABELS[item.type]}
          </span>
          <b className="font-black">{item.title}</b>
        </p>
        {item.type === "transport" && (item.from !== "" || item.to !== "") ? (
          <p className="text-sm font-bold">
            {item.from} → {item.to}
          </p>
        ) : null}
        {item.nights !== null ? <p className="text-sm font-bold">住 {item.nights} 晚</p> : null}
        {place !== "" ? <p className="break-words text-sm">{place}</p> : null}
        {item.note !== "" ? <p className="whitespace-pre-line break-words text-sm opacity-85">{item.note}</p> : null}
        {item.cost !== null ? <p className="text-sm font-black">{formatCost(item.cost)}</p> : null}
        {item.mapsUrl !== "" || item.url !== "" ? (
          <p className="mt-0.5 flex gap-3 text-sm font-black underline">
            {item.mapsUrl !== "" ? (
              <a href={item.mapsUrl} target="_blank" rel={LINK_REL}>
                地圖
              </a>
            ) : null}
            {item.url !== "" ? (
              <a href={item.url} target="_blank" rel={LINK_REL}>
                官網
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/**
 * 唯讀的旅程版面：編輯畫面的「預覽」與公開頁（P3c）共用。純展示（沒有 hooks 與事件），
 * 所有天依序排開，天數導覽用頁內錨點，沒有 JavaScript 也能完整閱讀。
 */
export function TripView({ trip, copyHref }: { trip: PublicTrip; copyHref?: string }) {
  const range = tripDateRange(trip.startDate, trip.days.length);
  const meta = [trip.destination, range, `${trip.days.length} 天`].filter((part) => part !== "").join(" · ");
  const totals = trip.showCosts ? costTotals(trip) : [];
  return (
    <article>
      <header className={cn(cardClassName, `!rounded-3xl p-4 !shadow-[5px_5px_0_var(--foreground)] ${TRIP_COLOR_CLASS[trip.color]}`)}>
        {trip.ownerHandle !== "" ? <p className="text-xs font-black opacity-75">由 @{trip.ownerHandle} 規劃</p> : null}
        <h1 className="mt-0.5 break-words text-3xl font-black leading-tight">{trip.title}</h1>
        <p className="mt-1 text-sm font-bold">{meta}</p>
        {trip.summary !== "" ? <p className="mt-2 whitespace-pre-line break-words text-sm">{trip.summary}</p> : null}
      </header>

      {trip.days.length > 1 ? (
        <nav aria-label="天數" className="sticky top-0 z-10 -mx-1 mt-3 bg-background px-1 py-2">
          <ol className="flex gap-2 overflow-x-auto pb-1">
            {trip.days.map((_, i) => (
              <li key={i} className="shrink-0">
                <a
                  href={`#day-${i + 1}`}
                  className="block min-w-14 rounded-xl border-[3px] border-foreground bg-white px-2 py-0.5 text-center text-sm font-black leading-tight"
                >
                  第 {i + 1} 天
                  <span className="block text-[11px] font-bold opacity-75">{dayDateLabel(trip.startDate, i)}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      {trip.days.map((day, i) => (
        <section key={i} id={`day-${i + 1}`} aria-labelledby={`day-${i + 1}-title`} className="mt-5 scroll-mt-16">
          <h2 id={`day-${i + 1}-title`} className="text-xl font-black">
            第 {i + 1} 天
            {dayDateLabel(trip.startDate, i) !== "" ? <span className="ml-2 text-sm font-bold">{dayDateLabel(trip.startDate, i)}</span> : null}
            {day.title !== "" ? <span className="ml-2">{day.title}</span> : null}
          </h2>
          {day.note !== "" ? <p className="mt-1 whitespace-pre-line break-words text-sm">{day.note}</p> : null}
          {day.items.length === 0 ? (
            <p className="mt-2 text-sm opacity-70">這一天還沒有行程</p>
          ) : (
            <ol className="mt-2 grid gap-2.5">
              {day.items.map((item, j) => (
                <ItemCard key={j} item={item} />
              ))}
            </ol>
          )}
        </section>
      ))}

      {copyHref !== undefined ? (
        <a href={copyHref} className={cn(buttonVariants({ variant: "brand" }), "mt-6 block text-center")}>
          複製到我的旅程
        </a>
      ) : null}

      {totals.length > 0 ? (
        <p className={cn(cardClassName, "mt-6 !rounded-2xl px-3 py-2 text-sm font-black !shadow-[3px_3px_0_var(--foreground)]")}>
          費用合計　{totals.map(formatCost).join(" ＋ ")}
        </p>
      ) : null}
    </article>
  );
}
