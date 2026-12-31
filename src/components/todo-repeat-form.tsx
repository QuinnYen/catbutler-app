"use client";

import type { ReactNode } from "react";
import { NumberField } from "@/components/number-field";
import {
  REPEAT_UNIT_LABEL,
  WEEKDAY_LABELS,
  dayOfMonth,
  nthWeekdayLabel,
  repeatSummary,
  weekdayOf,
} from "@/lib/todo-format";
import { REPEAT_FREQS, type Repeat, type RepeatEnd, type RepeatFreq } from "@/schemas/todo-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

interface TodoRepeatFormProps {
  value: Repeat | null;
  /** 重複以待辦日期為基準；沒有日期時不能設定重複。 */
  dueDate: string | null;
  onChange: (value: Repeat | null) => void;
}

const chipClass =
  "block cursor-pointer rounded-full border-[3px] border-foreground bg-white px-3 py-1 text-center text-sm font-bold peer-checked:bg-mint peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2";

function defaultRepeat(dueDate: string): Repeat {
  return {
    freq: "week",
    interval: 1,
    weekdays: [weekdayOf(dueDate)],
    monthMode: "date",
    end: { type: "never" },
  };
}

export function TodoRepeatForm({ value, dueDate, onChange }: TodoRepeatFormProps) {
  if (dueDate === null) {
    return <p className="rounded-xl border-[3px] border-foreground bg-lemon px-3 py-2 text-sm font-bold">請先在上一頁選好日期，才能設定重複。</p>;
  }

  function changeFreq(freq: RepeatFreq) {
    if (!value || dueDate === null) return;
    onChange({ ...value, freq, weekdays: freq === "week" ? [weekdayOf(dueDate)] : [] });
  }

  function toggleWeekday(day: number) {
    if (!value) return;
    const next = value.weekdays.includes(day)
      ? value.weekdays.filter((d) => d !== day)
      : [...value.weekdays, day];
    if (next.length > 0) onChange({ ...value, weekdays: next });
  }

  function changeEnd(end: RepeatEnd) {
    if (value) onChange({ ...value, end });
  }

  return (
    <>
      <p className="rounded-xl border-[3px] border-foreground bg-lemon px-3 py-1.5 text-sm font-bold">
        {repeatSummary(value, dueDate)}
      </p>
      <div role="radiogroup" aria-label="是否重複" className="flex gap-2">
        {[
          { on: false, label: "不重複" },
          { on: true, label: "自訂重複" },
        ].map((option) => (
          <label key={option.label} className="relative">
            <input
              type="radio"
              name="repeat-mode"
              className="peer sr-only"
              checked={(value !== null) === option.on}
              onChange={() => onChange(option.on ? (value ?? defaultRepeat(dueDate)) : null)}
            />
            <span className={chipClass}>{option.label}</span>
          </label>
        ))}
      </div>

      {value ? (
        <>
          <div>
            <span className="mb-1 block text-xs font-bold">多久一次</span>
            <div className="flex items-center gap-2 font-bold">
              每
              <NumberField
                label="間隔"
                value={value.interval}
                min={1}
                max={999}
                className="w-[4.5rem]"
                onCommit={(interval) => onChange({ ...value, interval })}
              />
              <NativeSelect aria-label="單位"
                value={value.freq}
                onChange={(e) => changeFreq(e.target.value as RepeatFreq)}
                className="flex-1"
>
                {REPEAT_FREQS.map((freq) => (
                  <option key={freq} value={freq}>
                    {REPEAT_UNIT_LABEL[freq]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          {value.freq === "week" ? (
            <div>
              <span className="mb-1 block text-xs font-bold">星期幾</span>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_LABELS.map((label, day) => (
                  <label key={label} className="relative">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={value.weekdays.includes(day)}
                      onChange={() => toggleWeekday(day)}
                    />
                    <span className={`${chipClass} rounded-xl px-0`}>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {value.freq === "month" ? (
            <div>
              <span className="mb-1 block text-xs font-bold">每月哪一天</span>
              <div role="radiogroup" aria-label="每月哪一天" className="flex flex-wrap gap-2">
                {[
                  { mode: "date" as const, label: `${dayOfMonth(dueDate)} 號` },
                  { mode: "nth" as const, label: nthWeekdayLabel(dueDate) },
                ].map((option) => (
                  <label key={option.mode} className="relative">
                    <input
                      type="radio"
                      name="repeat-month-mode"
                      className="peer sr-only"
                      checked={value.monthMode === option.mode}
                      onChange={() => onChange({ ...value, monthMode: option.mode })}
                    />
                    <span className={chipClass}>{option.label}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <span className="mb-1 block text-xs font-bold">持續多久</span>
            <div role="radiogroup" aria-label="持續多久" className="grid gap-1.5">
              <EndRow selected={value.end.type === "never"} onSelect={() => changeEnd({ type: "never" })}>
                永遠
              </EndRow>
              <EndRow
                selected={value.end.type === "count"}
                onSelect={() => changeEnd({ type: "count", count: 10 })}
              >
                重複
                {value.end.type === "count" ? (
                  <NumberField
                    label="次數"
                    value={value.end.count}
                    min={1}
                    max={999}
                    className="!min-h-8 w-16"
                    onCommit={(count) => changeEnd({ type: "count", count })}
                  />
                ) : null}
                次
              </EndRow>
              <EndRow
                selected={value.end.type === "until"}
                onSelect={() => changeEnd({ type: "until", date: dueDate })}
              >
                至
                {value.end.type === "until" ? (
                  <Input type="date"
                    aria-label="結束日期"
                    value={value.end.date}
                    min={dueDate}
                    onChange={(e) => {
                      if (e.target.value !== "") changeEnd({ type: "until", date: e.target.value });
                    }}
                    className="!min-h-8 min-w-0 flex-1"
 />
                ) : null}
              </EndRow>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

interface EndRowProps {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

function EndRow({ selected, onSelect, children }: EndRowProps) {
  return (
    <label
      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border-[3px] border-foreground px-3 font-bold ${
        selected ? "bg-mint" : "bg-white"
      }`}
    >
      <input
        type="radio"
        name="repeat-end"
        checked={selected}
        onChange={onSelect}
        className="size-4 shrink-0 accent-foreground"
      />
      {children}
    </label>
  );
}
