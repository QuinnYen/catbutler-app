"use client";

import { useState, type FormEvent } from "react";
import { SheetBody, SheetFooter, SheetHeader } from "@/components/sheet";
import { WEEKDAY_ORDER, weekdayChar } from "@/lib/daily-calc";
import { createDaily, setDailyArchived, updateDaily } from "@/lib/daily-store";
import { getDb } from "@/lib/firebase";
import type { Daily } from "@/schemas/daily";
import { ALL_WEEKDAYS, DAILY_NOTE_MAX, DAILY_TITLE_MAX, dailyInputSchema } from "@/schemas/daily-input";

interface DailyEditorProps {
  uid: string;
  /** null 代表新增。 */
  daily: Daily | null;
  /** 新增時的開始日期（今天）。 */
  today: string;
  onDone: () => void;
  /** 儲存或封存被伺服器拒絕時（彈窗已關閉）用來提示。 */
  onFail: (message: string) => void;
}

type Mode = "every" | "some";

const labelClass = "mb-1 block text-xs font-bold";

export function DailyEditor({ uid, daily, today, onDone, onFail }: DailyEditorProps) {
  const [title, setTitle] = useState(daily?.title ?? "");
  const [note, setNote] = useState(daily?.note ?? "");
  const [mode, setMode] = useState<Mode>(daily && daily.weekdays.length < 7 ? "some" : "every");
  const [selected, setSelected] = useState<number[]>(daily && daily.weekdays.length < 7 ? daily.weekdays : []);
  const [startDate, setStartDate] = useState(daily?.startDate ?? today);
  const [error, setError] = useState<string | null>(null);

  function toggleWeekday(day: number) {
    setSelected((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = dailyInputSchema.safeParse({
      title,
      note,
      weekdays: mode === "every" ? [...ALL_WEEKDAYS] : selected,
      startDate,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    const write = daily ? updateDaily(getDb(), uid, daily.id, parsed.data) : createDaily(getDb(), uid, parsed.data);
    write.catch(() => onFail("儲存失敗，已還原，請再試一次"));
    onDone();
  }

  function handleArchive() {
    if (!daily) return;
    setDailyArchived(getDb(), uid, daily.id, true).catch(() => onFail("封存失敗，已還原，請再試一次"));
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
      <SheetHeader title={daily ? "編輯每日項目" : "新增每日項目"} onClose={onDone} />
      <SheetBody>
        <label className="block">
          <span className={labelClass}>名稱</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={DAILY_TITLE_MAX}
            placeholder="每天要做的事，例如：早晨伸展"
            className="neo-field"
          />
        </label>

        <div>
          <span className={labelClass}>重複</span>
          <div role="radiogroup" aria-label="重複" className="grid grid-cols-2 overflow-hidden rounded-full border-[3px] border-foreground">
            {(["every", "some"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={`min-h-10 text-sm font-black ${value === "some" ? "border-l-[3px] border-foreground" : ""} ${
                  mode === value ? "bg-brand" : "bg-white"
                }`}
              >
                {value === "every" ? "每天" : "指定星期"}
              </button>
            ))}
          </div>
          {mode === "some" ? (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="星期">
              {WEEKDAY_ORDER.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={selected.includes(day)}
                  aria-label={`週${weekdayChar(day)}`}
                  onClick={() => toggleWeekday(day)}
                  className={`size-10 rounded-xl border-[3px] border-foreground text-sm font-black ${
                    selected.includes(day) ? "bg-lemon shadow-[2px_2px_0_var(--foreground)]" : "bg-white"
                  }`}
                >
                  {weekdayChar(day)}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <label className="block">
          <span className={labelClass}>開始日期（之前的日子不算漏打）</span>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="neo-field" />
        </label>

        <label className="block">
          <span className={labelClass}>備註</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={DAILY_NOTE_MAX}
            rows={2}
            className="neo-field py-1.5"
          />
        </label>
        {error ? <p className="text-sm font-bold text-red-700">{error}</p> : null}
      </SheetBody>
      <SheetFooter>
        {daily ? (
          <button type="button" onClick={handleArchive} className="min-h-11 rounded-xl px-2 text-sm font-black text-red-700">
            封存
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" onClick={onDone} className="neo-btn">
          取消
        </button>
        <button type="submit" className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]">
          儲存
        </button>
      </SheetFooter>
    </form>
  );
}
