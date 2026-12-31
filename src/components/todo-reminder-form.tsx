"use client";

import { NumberField } from "@/components/number-field";
import {
  REMINDER_UNIT_LABEL,
  monthDay,
  reminderFireAt,
} from "@/lib/todo-format";
import { REMINDER_MAX, REMINDER_UNITS, type Reminder, type ReminderUnit, isDayUnit } from "@/schemas/todo-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

interface TodoReminderFormProps {
  value: readonly Reminder[];
  dueDate: string | null;
  dueTime: string | null;
  onChange: (value: Reminder[]) => void;
}

const DEFAULT_AT = "09:00";

export function TodoReminderForm({ value, dueDate, dueTime, onChange }: TodoReminderFormProps) {
  if (dueDate === null) {
    return <p className="rounded-xl border-[3px] border-foreground bg-lemon px-3 py-2 text-sm font-bold">請先在上一頁選好日期，才能設定提醒。</p>;
  }

  function patch(index: number, next: Reminder) {
    onChange(value.map((r, i) => (i === index ? next : r)));
  }

  function changeUnit(index: number, reminder: Reminder, unit: ReminderUnit) {
    patch(index, { ...reminder, unit, at: isDayUnit(unit) ? (reminder.at ?? DEFAULT_AT) : null });
  }

  return (
    <>
      <p className="rounded-xl border-[3px] border-foreground bg-lemon px-3 py-1.5 text-sm font-bold">
        {monthDay(dueDate)} {dueTime ?? "未設定時間"} 的待辦
      </p>
      {value.length === 0 ? <p className="py-2 text-center text-sm">目前不提醒。</p> : null}
      {value.map((reminder, index) => {
        const fire = reminderFireAt(reminder, dueDate, dueTime);
        return (
          <div key={index} className="grid gap-1 rounded-2xl border-[3px] border-foreground p-2">
            <div className="flex items-center gap-2 font-bold">
              提前
              <NumberField
                label="數值"
                value={reminder.amount}
                min={0}
                max={999}
                className="w-[3.75rem]"
                onCommit={(amount) => patch(index, { ...reminder, amount })}
              />
              <NativeSelect aria-label="單位"
                value={reminder.unit}
                onChange={(e) => changeUnit(index, reminder, e.target.value as ReminderUnit)}
                className="flex-1"
>
                {REMINDER_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {REMINDER_UNIT_LABEL[unit]}
                  </option>
                ))}
              </NativeSelect>
              <button
                type="button"
                aria-label="刪除這筆提醒"
                onClick={() => onChange(value.filter((_, i) => i !== index))}
                className="flex size-9 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-white font-black"
              >
                ×
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              {reminder.at !== null ? (
                <>
                  <span className="text-sm">於</span>
                  <Input type="time"
                    aria-label="提醒時間"
                    value={reminder.at}
                    onChange={(e) => {
                      if (e.target.value !== "") patch(index, { ...reminder, at: e.target.value });
                    }}
                    className="!min-h-9 !w-32"
 />
                </>
              ) : null}
              <span className="opacity-75">
                {fire ? `${monthDay(fire.date)} ${fire.time} 提醒` : "待辦沒有設定時間，這筆不會提醒"}
              </span>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        disabled={value.length >= REMINDER_MAX}
        onClick={() => onChange([...value, { amount: 1, unit: "day", at: DEFAULT_AT }])}
        className="min-h-10 rounded-2xl border-[3px] border-dashed border-foreground bg-white font-black disabled:opacity-50"
      >
        {value.length >= REMINDER_MAX ? `最多 ${REMINDER_MAX} 筆提醒` : "＋ 新增提醒"}
      </button>
    </>
  );
}
