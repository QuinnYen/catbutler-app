"use client";

import { useState, type FormEvent } from "react";
import { DialogBody, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { TRIP_COLOR_CLASS } from "@/components/trip-view";
import { getDb } from "@/lib/firebase";
import { emptyDay } from "@/lib/trip-edit";
import { createTrip, trashTrip, updateTripMeta } from "@/lib/trip-store";
import type { Trip } from "@/schemas/trip";
import {
  TRIP_COLORS,
  TRIP_DESTINATION_MAX,
  TRIP_MAX_DAYS,
  TRIP_SUMMARY_MAX,
  TRIP_TITLE_MAX,
  tripInputSchema,
  tripMetaSchema,
  type TripColor,
} from "@/schemas/trip-input";

const COLOR_LABEL: Readonly<Record<TripColor, string>> = {
  mint: "薄荷",
  lemon: "檸檬",
  lilac: "薰衣草",
  salmon: "鮭魚",
  coral: "珊瑚",
};

interface TripEditorProps {
  uid: string;
  /** null 代表新增。 */
  trip: Trip | null;
  /** 新增旅程成功建立（本機）後，帶新旅程的 id。 */
  onCreated: (id: string) => void;
  onDone: () => void;
  /** 儲存或刪除被伺服器拒絕時（彈窗已關閉）用來提示。 */
  onFail: (message: string) => void;
}

const labelClass = "mb-1 block text-xs font-bold";

export function TripEditor({ uid, trip, onCreated, onDone, onFail }: TripEditorProps) {
  const [title, setTitle] = useState(trip?.title ?? "");
  const [destination, setDestination] = useState(trip?.destination ?? "");
  const [startDate, setStartDate] = useState(trip?.startDate ?? "");
  const [dayCount, setDayCount] = useState("3");
  const [currency, setCurrency] = useState(trip?.currency ?? "TWD");
  const [color, setColor] = useState<TripColor>(trip?.color ?? "mint");
  const [summary, setSummary] = useState(trip?.summary ?? "");
  const [showCosts, setShowCosts] = useState(trip?.showCosts ?? false);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const meta = {
      title,
      destination,
      summary,
      startDate: startDate === "" ? null : startDate,
      currency: currency.trim().toUpperCase(),
      color,
      showCosts,
    };
    if (trip) {
      const parsed = tripMetaSchema.safeParse(meta);
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "格式不正確");
        return;
      }
      updateTripMeta(getDb(), uid, trip.id, parsed.data).catch(() => onFail("儲存失敗，已還原，請再試一次"));
      onDone();
      return;
    }
    const count = Number(dayCount);
    if (!Number.isInteger(count) || count < 1 || count > TRIP_MAX_DAYS) {
      setError(`天數需為 1 到 ${TRIP_MAX_DAYS} 的整數`);
      return;
    }
    const parsed = tripInputSchema.safeParse({ ...meta, days: Array.from({ length: count }, emptyDay) });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    const { id, written } = createTrip(getDb(), uid, parsed.data);
    written.catch(() => onFail("新增失敗，已還原，請再試一次"));
    onCreated(id);
  }

  function handleDelete() {
    if (!trip) return;
    trashTrip(getDb(), uid, trip.id).catch(() => onFail("刪除失敗，已還原，請再試一次"));
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <DialogHeader title={trip ? "編輯旅程" : "新增旅程"} onClose={onDone} />
      <DialogBody>
        <label className="block">
          <span className={labelClass}>旅程名稱</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={TRIP_TITLE_MAX}
            placeholder="例如：京都三天兩夜"
            className="neo-field"
          />
        </label>
        <label className="block">
          <span className={labelClass}>目的地</span>
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            maxLength={TRIP_DESTINATION_MAX}
            placeholder="例如：京都、大阪"
            className="neo-field"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>第一天的日期（可留空）</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="neo-field" />
          </label>
          {trip ? (
            <label className="block">
              <span className={labelClass}>預設幣別</span>
              <input value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} className="neo-field uppercase" />
            </label>
          ) : (
            <label className="block">
              <span className={labelClass}>天數</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={TRIP_MAX_DAYS}
                value={dayCount}
                onChange={(e) => setDayCount(e.target.value)}
                className="neo-field"
              />
            </label>
          )}
        </div>
        {trip ? null : (
          <label className="block">
            <span className={labelClass}>預設幣別</span>
            <input value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} className="neo-field uppercase" />
          </label>
        )}

        <div>
          <span className={labelClass}>封面顏色</span>
          <div role="radiogroup" aria-label="封面顏色" className="flex flex-wrap gap-2">
            {TRIP_COLORS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={color === value}
                onClick={() => setColor(value)}
                className={`min-h-10 rounded-xl border-[3px] border-foreground px-3 text-sm font-black ${TRIP_COLOR_CLASS[value]} ${
                  color === value ? "shadow-[3px_3px_0_var(--foreground)]" : "opacity-60"
                }`}
              >
                {COLOR_LABEL[value]}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className={labelClass}>簡介</span>
          <textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            maxLength={TRIP_SUMMARY_MAX}
            rows={3}
            className="neo-field py-1.5"
          />
        </label>

        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={showCosts} onChange={(e) => setShowCosts(e.target.checked)} className="size-5 accent-foreground" />
          公開頁顯示費用（訂位代號與住宿地址永遠不公開）
        </label>
        {error ? <p className="text-sm font-bold text-red-700">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        {trip ? (
          <button type="button" onClick={handleDelete} className="min-h-11 rounded-xl px-2 text-sm font-black text-red-700">
            刪除
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" onClick={onDone} className="neo-btn">
          取消
        </button>
        <button type="submit" className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]">
          {trip ? "儲存" : "建立"}
        </button>
      </DialogFooter>
    </form>
  );
}
