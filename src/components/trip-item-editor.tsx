"use client";

import { useState, type FormEvent } from "react";
import { DialogBody, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { addItem, dayDateLabel, emptyItem, findItem, moveItem, removeItem, replaceItem } from "@/lib/trip-edit";
import {
  ITEM_ADDRESS_MAX,
  ITEM_BOOKING_MAX,
  ITEM_MAX_NIGHTS,
  ITEM_NOTE_MAX,
  ITEM_PLACE_MAX,
  ITEM_ROUTE_MAX,
  ITEM_TITLE_MAX,
  ITEM_TYPES,
  ITEM_TYPE_LABELS,
  tripDaysSchema,
  tripItemSchema,
  type ItemType,
  type TripDay,
  type TripItem,
} from "@/schemas/trip-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

interface TripItemEditorProps {
  /** null 代表新增。 */
  item: TripItem | null;
  /** 新增時預設放在哪一天（0 起算）。 */
  dayIndex: number;
  days: readonly TripDay[];
  startDate: string | null;
  /** 費用沒填幣別時用旅程的預設幣別。 */
  currency: string;
  /** 驗證通過的新「天」陣列；呼叫端負責寫入。 */
  onSave: (days: TripDay[]) => void;
  onDone: () => void;
}

const labelClass = "mb-1 block text-xs font-bold";

export function TripItemEditor({ item, dayIndex, days, startDate, currency, onSave, onDone }: TripItemEditorProps) {
  const [draft] = useState<TripItem>(() => item ?? emptyItem("sight"));
  const [type, setType] = useState<ItemType>(draft.type);
  const [title, setTitle] = useState(draft.title);
  const [startTime, setStartTime] = useState(draft.startTime ?? "");
  const [endTime, setEndTime] = useState(draft.endTime ?? "");
  const [placeName, setPlaceName] = useState(draft.placeName);
  const [address, setAddress] = useState(draft.address);
  const [mapsUrl, setMapsUrl] = useState(draft.mapsUrl);
  const [from, setFrom] = useState(draft.from);
  const [to, setTo] = useState(draft.to);
  const [nights, setNights] = useState(draft.nights === null ? "" : String(draft.nights));
  const [note, setNote] = useState(draft.note);
  const [url, setUrl] = useState(draft.url);
  const [amount, setAmount] = useState(draft.cost === null ? "" : String(draft.cost.amount));
  const [costCurrency, setCostCurrency] = useState(draft.cost?.currency ?? currency);
  const [bookingRef, setBookingRef] = useState(draft.bookingRef);
  const [hidden, setHidden] = useState(draft.hidden);
  const [day, setDay] = useState(item ? (findItem(days, item.id)?.day ?? dayIndex) : dayIndex);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const costNumber = Number(amount);
    if (amount.trim() !== "" && Number.isNaN(costNumber)) {
      setError("費用需為數字");
      return;
    }
    const parsed = tripItemSchema.safeParse({
      id: draft.id,
      type,
      title,
      startTime: startTime === "" ? null : startTime,
      endTime: endTime === "" ? null : endTime,
      placeName,
      address,
      mapsUrl: mapsUrl.trim(),
      from: type === "transport" ? from : "",
      to: type === "transport" ? to : "",
      nights: type === "lodging" && nights.trim() !== "" ? Number(nights) : null,
      note,
      url: url.trim(),
      cost: amount.trim() === "" ? null : { amount: costNumber, currency: costCurrency.trim().toUpperCase() },
      bookingRef,
      hidden,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    const found = item ? findItem(days, item.id) : null;
    const next = !item
      ? addItem(days, day, parsed.data)
      : found?.day === day
        ? replaceItem(days, parsed.data)
        : moveItem(replaceItem(days, parsed.data), parsed.data.id, day);
    const checked = tripDaysSchema.safeParse(next);
    if (!checked.success) {
      setError(checked.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    onSave(checked.data);
    onDone();
  }

  function handleDelete() {
    if (!item) return;
    onSave(removeItem(days, item.id));
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <DialogHeader title={item ? "編輯項目" : "新增項目"} onClose={onDone} />
      <DialogBody>
        <div role="radiogroup" aria-label="類型" className="flex flex-wrap gap-1.5">
          {ITEM_TYPES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={type === value}
              onClick={() => setType(value)}
              className={`min-h-9 rounded-xl border-[3px] border-foreground px-3 text-sm font-black ${
                type === value ? "bg-lemon shadow-[2px_2px_0_var(--foreground)]" : "bg-white"
              }`}
            >
              {ITEM_TYPE_LABELS[value]}
            </button>
          ))}
        </div>

        <label className="block">
          <span className={labelClass}>名稱</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={ITEM_TITLE_MAX} />
        </label>

        <label className="block">
          <span className={labelClass}>第幾天</span>
          <NativeSelect value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {days.map((_, i) => (
              <option key={i} value={i}>
                第 {i + 1} 天 {dayDateLabel(startDate, i)}
              </option>
            ))}
          </NativeSelect>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>開始時間</span>
            <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>結束時間</span>
            <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </label>
        </div>

        {type === "transport" ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={labelClass}>出發地</span>
              <Input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={ITEM_ROUTE_MAX} />
            </label>
            <label className="block">
              <span className={labelClass}>目的地</span>
              <Input value={to} onChange={(e) => setTo(e.target.value)} maxLength={ITEM_ROUTE_MAX} />
            </label>
          </div>
        ) : null}

        {type === "lodging" ? (
          <label className="block">
            <span className={labelClass}>住幾晚</span>
            <Input type="number"
              inputMode="numeric"
              min={1}
              max={ITEM_MAX_NIGHTS}
              value={nights}
              onChange={(e) => setNights(e.target.value)}
              
 />
          </label>
        ) : null}

        <label className="block">
          <span className={labelClass}>地點名稱</span>
          <Input value={placeName} onChange={(e) => setPlaceName(e.target.value)} maxLength={ITEM_PLACE_MAX} />
        </label>
        <label className="block">
          <span className={labelClass}>{type === "lodging" ? "地址（住宿的地址不會公開）" : "地址"}</span>
          <Input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={ITEM_ADDRESS_MAX} />
        </label>
        <label className="block">
          <span className={labelClass}>地圖連結（https）</span>
          <Input type="url" value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} />
        </label>
        <label className="block">
          <span className={labelClass}>官網或票券連結（https）</span>
          <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>

        <div className="grid grid-cols-[1fr_5.5rem] gap-3">
          <label className="block">
            <span className={labelClass}>費用（整數，留空代表沒有）</span>
            <Input type="text" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>幣別</span>
            <Input value={costCurrency} onChange={(e) => setCostCurrency(e.target.value)} maxLength={3} className="uppercase" />
          </label>
        </div>

        <label className="block">
          <span className={labelClass}>備註</span>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={ITEM_NOTE_MAX} rows={2} className="py-1.5" />
        </label>
        <label className="block">
          <span className={labelClass}>訂位、訂房、訂票代號（永遠不公開）</span>
          <Input value={bookingRef} onChange={(e) => setBookingRef(e.target.value)} maxLength={ITEM_BOOKING_MAX} />
        </label>
        <label className="flex items-center gap-2 text-sm font-bold">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} className="size-5 accent-foreground" />
          不公開（整個項目不會出現在分享頁）
        </label>
        {error ? <p className="text-sm font-bold text-red-700">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        {item ? (
          <button type="button" onClick={handleDelete} className="min-h-11 rounded-xl px-2 text-sm font-black text-red-700">
            刪除
          </button>
        ) : null}
        <span className="flex-1" />
        <Button type="button" onClick={onDone}>
          取消
        </Button>
        <Button variant="brand" type="submit">
          儲存
        </Button>
      </DialogFooter>
    </form>
  );
}
