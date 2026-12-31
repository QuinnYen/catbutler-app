"use client";

import Link from "next/link";
import { useState } from "react";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { SortableTripItems } from "@/components/sortable-trip-items";
import { TripShareSheet } from "@/components/trip-share-sheet";
import { TripEditor } from "@/components/trip-editor";
import { TripItemEditor } from "@/components/trip-item-editor";
import { TRIP_COLOR_CLASS, TripView } from "@/components/trip-view";
import { getDb } from "@/lib/firebase";
import { addDay, dayDateLabel, findItem, itemCount, removeDay, reorderDayItems, setDayText, tripDateRange } from "@/lib/trip-edit";
import { toPublicTrip } from "@/lib/trip-public";
import { saveTripDays } from "@/lib/trip-store";
import type { Trip } from "@/schemas/trip";
import {
  DAY_NOTE_MAX,
  DAY_TITLE_MAX,
  TRIP_MAX_DAYS,
  VISIBILITY_LABEL,
  tripDaysSchema,
  type TripDay,
  type TripItem,
} from "@/schemas/trip-input";

interface TripDetailProps {
  uid: string;
  handle: string;
  trip: Trip;
}

type ItemEditorState = { mode: "new" } | { mode: "edit"; id: string };

const BACK_BUTTON = "neo-btn flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]";

interface DayTextProps {
  day: TripDay;
  onCommit: (text: { title: string; note: string }) => void;
}

/** 當天的標題與備註：離開欄位時才寫入（呼叫端以天的序號當 key，換天就重新載入）。 */
function DayText({ day, onCommit }: DayTextProps) {
  const [title, setTitle] = useState(day.title);
  const [note, setNote] = useState(day.note);
  const commit = () => {
    if (title.trim() !== day.title || note.trim() !== day.note) onCommit({ title, note });
  };
  return (
    <div className="mt-3 grid gap-2">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        maxLength={DAY_TITLE_MAX}
        placeholder="當天標題（選填），例如：伏見與東山"
        aria-label="當天標題"
        className="neo-field"
      />
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={commit}
        maxLength={DAY_NOTE_MAX}
        rows={1}
        placeholder="當天備註（選填）"
        aria-label="當天備註"
        className="neo-field py-1.5"
      />
    </div>
  );
}

export function TripDetail({ uid, handle, trip }: TripDetailProps) {
  const [dayIndex, setDayIndex] = useState(0);
  const [itemEditor, setItemEditor] = useState<ItemEditorState | null>(null);
  const [metaOpen, setMetaOpen] = useState(false);
  const [confirmDay, setConfirmDay] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const days = trip.days;
  const current = Math.min(dayIndex, days.length - 1);
  const day = days[current];
  const editingItem = itemEditor?.mode === "edit" ? (findItem(days, itemEditor.id)?.item ?? null) : null;
  const itemEditorOpen = itemEditor?.mode === "new" || (itemEditor?.mode === "edit" && editingItem !== null);

  function fail(message: string) {
    setActionError(message);
  }

  function save(next: TripDay[], message = "儲存失敗，已還原，請再試一次") {
    setActionError(null);
    const checked = tripDaysSchema.safeParse(next);
    if (!checked.success) {
      fail(checked.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    saveTripDays(getDb(), uid, trip.id, checked.data).catch(() => fail(message));
  }

  function handleAddDay() {
    if (days.length >= TRIP_MAX_DAYS) {
      fail(`最多 ${TRIP_MAX_DAYS} 天`);
      return;
    }
    save(addDay(days));
    setDayIndex(days.length);
  }

  function handleRemoveDay() {
    setConfirmDay(false);
    if (days.length <= 1) return;
    save(removeDay(days, current));
    setDayIndex(Math.max(0, current - 1));
  }

  function openItem(item: TripItem) {
    setItemEditor({ mode: "edit", id: item.id });
  }

  if (previewing) {
    return (
      <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setPreviewing(false)} className={BACK_BUTTON}>
            ‹ 結束預覽
          </button>
          <p className="flex-1 text-sm font-bold">訪客看到的樣子（分享設定請按「分享」）</p>
        </div>
        <div className="mt-4">
          <TripView trip={toPublicTrip(trip, handle)} />
        </div>
      </div>
    );
  }

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      <header className="flex items-center gap-2">
        <Link href="/app/trips" className={BACK_BUTTON}>
          ‹ 旅程
        </Link>
        <h1 className="min-w-0 flex-1 break-words text-2xl font-black leading-tight">{trip.title}</h1>
        <button type="button" onClick={() => setMetaOpen(true)} className="neo-btn rounded-full bg-brand shadow-[3px_3px_0_var(--foreground)]">
          編輯
        </button>
      </header>
      <p className="mt-1 text-sm font-bold">
        {[trip.destination, tripDateRange(trip.startDate, days.length), `${days.length} 天`, `${itemCount(days)} 項`]
          .filter((part) => part !== "")
          .join(" · ")}
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => setPreviewing(true)} className="neo-btn rounded-full shadow-[3px_3px_0_var(--foreground)]">
          預覽訪客看到的樣子
        </button>
        <button type="button" onClick={() => setShareOpen(true)} className="neo-btn rounded-full bg-brand shadow-[3px_3px_0_var(--foreground)]">
          分享 · {VISIBILITY_LABEL[trip.visibility]}
        </button>
      </div>
      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      <nav aria-label="天數" className="mt-4 flex gap-2 overflow-x-auto pb-2">
        {days.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-current={i === current ? "true" : undefined}
            onClick={() => setDayIndex(i)}
            className={`min-w-16 shrink-0 rounded-xl border-[3px] border-foreground px-2 py-0.5 text-center text-sm font-black leading-tight ${
              i === current ? `${TRIP_COLOR_CLASS[trip.color]} shadow-[2px_2px_0_var(--foreground)]` : "bg-white"
            }`}
          >
            第 {i + 1} 天
            <span className="block text-[11px] font-bold opacity-75">{dayDateLabel(trip.startDate, i) || "日期未定"}</span>
          </button>
        ))}
        <button
          type="button"
          aria-label="新增一天"
          onClick={handleAddDay}
          className="min-w-12 shrink-0 rounded-xl border-[3px] border-foreground bg-brand text-lg font-black"
        >
          ＋
        </button>
      </nav>

      {day ? (
        <section aria-label={`第 ${current + 1} 天`}>
          <DayText key={`${current}-${day.title}-${day.note}`} day={day} onCommit={(text) => save(setDayText(days, current, text))} />
          {day.items.length === 0 ? (
            <p className="mt-6 text-center text-sm">這一天還沒有行程，按下面的「新增項目」</p>
          ) : (
            <SortableTripItems
              items={day.items}
              onOpen={openItem}
              onReorder={(ids) => save(reorderDayItems(days, current, ids), "排序失敗，已還原，請再試一次")}
            />
          )}
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setItemEditor({ mode: "new" })}
              className="neo-btn flex-1 bg-brand shadow-[3px_3px_0_var(--foreground)]"
            >
              ＋ 新增項目
            </button>
            {days.length > 1 ? (
              <button
                type="button"
                onClick={() => (day.items.length === 0 ? handleRemoveDay() : setConfirmDay(true))}
                className="min-h-11 rounded-xl px-2 text-sm font-black text-red-700"
              >
                刪除這一天
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      <Dialog open={itemEditorOpen} onOpenChange={(open) => !open && setItemEditor(null)}>
        <DialogContent>
          {itemEditorOpen ? (
            <TripItemEditor
              key={editingItem?.id ?? "new"}
              item={editingItem}
              dayIndex={current}
              days={days}
              startDate={trip.startDate}
              currency={trip.currency}
              onSave={save}
              onDone={() => setItemEditor(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={metaOpen} onOpenChange={(open) => !open && setMetaOpen(false)}>
        <DialogContent>
          {metaOpen ? (
            <TripEditor uid={uid} trip={trip} onCreated={() => setMetaOpen(false)} onDone={() => setMetaOpen(false)} onFail={fail} />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={shareOpen} onOpenChange={(open) => !open && setShareOpen(false)}>
        <DialogContent>
          {shareOpen ? <TripShareSheet trip={trip} onClose={() => setShareOpen(false)} /> : null}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDay} onOpenChange={(open) => !open && setConfirmDay(false)}>
        <DialogContent>
          {confirmDay ? (
            <>
              <DialogHeader title="刪除這一天？" onClose={() => setConfirmDay(false)} />
              <DialogBody>
                <p className="text-sm">第 {current + 1} 天的 {day?.items.length ?? 0} 個項目會一起刪除，之後的天數往前遞補，無法還原。</p>
              </DialogBody>
              <DialogFooter>
                <span className="flex-1" />
                <button type="button" onClick={() => setConfirmDay(false)} className="neo-btn">
                  取消
                </button>
                <button type="button" onClick={handleRemoveDay} className="neo-btn border-red-700 text-red-700">
                  刪除
                </button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
