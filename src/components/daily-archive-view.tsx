"use client";

import { useState } from "react";
import { CloseIcon, RestoreIcon } from "@/components/icons";
import { Sheet, SheetBody, SheetFooter, SheetHeader } from "@/components/sheet";
import { deleteDaily, setDailyArchived } from "@/lib/daily-store";
import { weekdaysLabel } from "@/lib/daily-calc";
import { getDb } from "@/lib/firebase";
import type { Daily } from "@/schemas/daily";

interface DailyArchiveViewProps {
  uid: string;
  archived: readonly Daily[];
  onFail: (message: string) => void;
}

/** 已封存：還原（保留全部歷史），或永久刪除（連打卡歷史一起刪，先跳出確認框）。 */
export function DailyArchiveView({ uid, archived, onFail }: DailyArchiveViewProps) {
  const [pending, setPending] = useState<Daily | null>(null);

  function handleRestore(daily: Daily) {
    setDailyArchived(getDb(), uid, daily.id, false).catch(() => onFail("還原失敗，已復原，請再試一次"));
  }

  function handleDelete(daily: Daily) {
    setPending(null);
    deleteDaily(getDb(), uid, daily.id).catch(() => onFail("刪除失敗，請檢查網路後再試一次"));
  }

  return (
    <section aria-label="已封存" className="mt-4">
      <p className="text-sm">封存的項目不會出現在今天的清單，打卡歷史都會保留，還原後連續天數照舊計算。</p>
      {archived.length === 0 ? (
        <p className="mt-8 text-center text-sm">沒有已封存的項目</p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {archived.map((daily) => (
            <li
              key={daily.id}
              className="neo-box flex items-center gap-2 !rounded-xl !p-2 !pl-3 !shadow-[2px_2px_0_var(--foreground)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold">{daily.title}</span>
                <span className="block text-xs opacity-75">{weekdaysLabel(daily.weekdays)}</span>
              </span>
              <button
                type="button"
                aria-label={`還原：${daily.title}`}
                onClick={() => handleRestore(daily)}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-mint"
              >
                <RestoreIcon size={18} />
              </button>
              <button
                type="button"
                aria-label={`永久刪除：${daily.title}`}
                onClick={() => setPending(daily)}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-red-700 bg-white text-red-700"
              >
                <CloseIcon size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={pending !== null} title="確認" onClose={() => setPending(null)}>
        {pending ? (
          <>
            <SheetHeader title="永久刪除這個每日項目？" />
            <SheetBody>
              <p className="text-sm">「{pending.title}」與全部的打卡歷史都會刪除，無法復原。</p>
            </SheetBody>
            <SheetFooter>
              <button
                type="button"
                onClick={() => setPending(null)}
                className="min-h-11 flex-1 rounded-xl border-[3px] border-foreground bg-white font-bold"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => handleDelete(pending)}
                className="min-h-11 flex-1 rounded-xl border-[3px] border-red-700 bg-red-700 font-bold text-white"
              >
                永久刪除
              </button>
            </SheetFooter>
          </>
        ) : null}
      </Sheet>
    </section>
  );
}
