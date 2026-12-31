"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Search, Ellipsis, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { TrashView } from "@/components/trash-view";
import { TripDetail } from "@/components/trip-detail";
import { TripEditor } from "@/components/trip-editor";
import { TRIP_COLOR_CLASS } from "@/components/trip-view";
import { getDb } from "@/lib/firebase";
import { itemCount, tripDateRange } from "@/lib/trip-edit";
import { deleteTrip, emptyTripTrash, restoreTrip } from "@/lib/trip-store";
import { trashDaysLeft, trashedItems } from "@/lib/todo-view";
import { useTrips } from "@/lib/use-trips";
import type { Trip } from "@/schemas/trip";
import { TRASH_DAYS } from "@/schemas/todo-input";
import { TRIP_MAX_TRIPS, VISIBILITY_LABEL } from "@/schemas/trip-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { inputClassName } from "@/components/ui/input";

interface TripBoardProps {
  uid: string;
  /** 預覽時顯示的「由 @handle 規劃」；使用者文件還沒載入時為空字串。 */
  handle: string;
}

const ICON_BUTTON =
  "flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-white shadow-[3px_3px_0_var(--foreground)]";
const BACK_BUTTON = cn(buttonVariants(), "flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]");

function TripCard({ trip }: { trip: Trip }) {
  const meta = [trip.destination, tripDateRange(trip.startDate, trip.days.length) || "日期未定", `${trip.days.length} 天`, `${itemCount(trip.days)} 項`]
    .filter((part) => part !== "")
    .join(" · ");
  return (
    <li>
      <Link
        href={`/app/trips?id=${trip.id}`}
        className={cn(cardClassName, `block !rounded-3xl p-4 !shadow-[5px_5px_0_var(--foreground)] ${TRIP_COLOR_CLASS[trip.color]}`)}
      >
        <span className="mb-1 inline-block rounded-full border-2 border-foreground bg-white px-2 text-xs font-black">
          {VISIBILITY_LABEL[trip.visibility]}
        </span>
        <b className="block break-words text-xl font-black leading-tight">{trip.title}</b>
        <span className="block text-sm font-bold">{meta}</span>
      </Link>
    </li>
  );
}

/** /app/trips：沒有 ?id= 是列表，有 ?id= 是旅程編輯（同頁切換，維持靜態頁與預取）。 */
export function TripBoard({ uid, handle }: TripBoardProps) {
  const { trips, error: loadError } = useTrips(uid);
  const router = useRouter();
  const id = useSearchParams().get("id");
  const [creating, setCreating] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  // 垃圾桶「已過期」的判斷以載入頁面的時間為準（同待辦）；TTL 本來就最多晚一天才刪。
  const [loadedAt] = useState(() => Date.now());
  const active = useMemo(
    () => (trips ?? []).filter((t) => t.purgeAt === null).toSorted((a, b) => b.updatedAt.toMillis() - a.updatedAt.toMillis()),
    [trips],
  );
  const trashed = useMemo(() => trashedItems(trips ?? [], loadedAt), [trips, loadedAt]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === "") return active;
    return active.filter((t) => `${t.title} ${t.destination}`.toLowerCase().includes(q));
  }, [active, query]);

  function fail(message: string) {
    setActionError(message);
  }

  if (loadError) return <p className="safe-px safe-pt mx-auto max-w-2xl text-sm font-bold text-red-700">{loadError}</p>;
  if (trips === null) return <p className="safe-px safe-pt mx-auto max-w-2xl text-sm">載入旅程中…</p>;

  if (id !== null) {
    const trip = active.find((t) => t.id === id);
    if (trip) return <TripDetail key={trip.id} uid={uid} handle={handle} trip={trip} />;
    return (
      <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
        <Link href="/app/trips" className={BACK_BUTTON}>
          ‹ 旅程
        </Link>
        <p className="mt-6 text-center text-sm">找不到這個旅程，可能已經刪除或在垃圾桶裡。</p>
      </div>
    );
  }

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      {trashOpen ? (
        <header className="flex items-center gap-3">
          <button type="button" onClick={() => setTrashOpen(false)} className={BACK_BUTTON}>
            ‹ 返回
          </button>
          <h1 className="flex-1 text-2xl font-black">垃圾桶</h1>
        </header>
      ) : (
        <header className="flex items-center gap-2">
          <Link href="/app" className={BACK_BUTTON}>
            ‹ 首頁
          </Link>
          <h1 className="min-w-0 flex-1 whitespace-nowrap text-2xl font-black">旅程</h1>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="更多" className={ICON_BUTTON}>
                <Ellipsis size={20} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => setTrashOpen(true)}>
                <Trash2 size={20} />
                垃圾桶
                {trashed.length > 0 ? (
                  <span className="ml-auto rounded-full border-2 border-foreground bg-lemon px-2 text-xs">{trashed.length}</span>
                ) : null}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
      )}

      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      {trashOpen ? (
        <TrashView
          noun="旅程"
          retentionDays={TRASH_DAYS}
          items={trashed.map((trip) => ({ id: trip.id, title: trip.title, daysLeft: trashDaysLeft(trip, loadedAt) }))}
          onRestore={(tripId) => {
            setActionError(null);
            restoreTrip(getDb(), uid, tripId).catch(() => fail("還原失敗，已復原，請再試一次"));
          }}
          onDelete={(tripId) => {
            setActionError(null);
            deleteTrip(getDb(), uid, tripId).catch(() => fail("刪除失敗，請檢查網路後再試一次"));
          }}
          onEmpty={() => {
            setActionError(null);
            emptyTripTrash(getDb(), uid, trashed.map((t) => t.id)).catch(() => fail("清空失敗，請檢查網路後再試一次"));
          }}
        />
      ) : (
        <section className="mt-4" aria-label="旅程列表">
          {active.length > 0 ? (
            <label className={cn(inputClassName, "flex items-center gap-2")}>
              <Search size={20} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋名稱或目的地"
                aria-label="搜尋旅程"
                className="min-w-0 flex-1 bg-transparent outline-none"
              />
            </label>
          ) : null}
          {active.length === 0 ? (
            <p className="mt-8 text-center text-sm">還沒有旅程，按「新增」建立第一個，或請 Claude 幫你整理行程。</p>
          ) : shown.length === 0 ? (
            <p className="mt-8 text-center text-sm">沒有符合的旅程</p>
          ) : (
            <ul className="mt-4 grid gap-4">
              {shown.map((trip) => (
                <TripCard key={trip.id} trip={trip} />
              ))}
            </ul>
          )}
          <div className="h-24" aria-hidden="true" />
          <div className="safe-px pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20">
            <div className="mx-auto flex max-w-2xl justify-end">
              <Button variant="brand"
                type="button"
                onClick={() => {
                  if (trips.length >= TRIP_MAX_TRIPS) {
                    fail(`旅程已達 ${TRIP_MAX_TRIPS} 個上限（含垃圾桶內的），請先到垃圾桶永久刪除不要的旅程`);
                    return;
                  }
                  setActionError(null);
                  setCreating(true);
                }}
                className="pointer-events-auto !min-h-14 rounded-full px-5 text-base font-black shadow-[4px_4px_0_var(--foreground)]"
>
                ＋ 新增
              </Button>
            </div>
          </div>
        </section>
      )}

      <Dialog open={creating} onOpenChange={(open) => !open && setCreating(false)}>
        <DialogContent>
          {creating ? (
            <TripEditor
              uid={uid}
              trip={null}
              onCreated={(newId) => {
                setCreating(false);
                router.push(`/app/trips?id=${newId}`);
              }}
              onDone={() => setCreating(false)}
              onFail={fail}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
