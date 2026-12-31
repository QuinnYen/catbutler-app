"use client";

import { useState } from "react";
import { X, RotateCcw } from "lucide-react";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** 垃圾桶一列：待辦與每日項目共用。 */
export interface TrashEntry {
  id: string;
  title: string;
  /** 標題前的小標籤（待辦的分類名稱）。 */
  label?: string;
  daysLeft: number;
}

interface TrashViewProps {
  /** 項目的稱呼，例如「待辦」「每日項目」，用在說明與確認文字。 */
  noun: string;
  retentionDays: number;
  items: readonly TrashEntry[];
  /** 動作都是樂觀的；失敗提示由呼叫端在 catch 處理。 */
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onEmpty: () => void;
}

type Pending = { kind: "restore" | "delete"; entry: TrashEntry } | { kind: "empty" };

/** 垃圾桶：還原、永久刪除、清空都先跳出確認框。 */
export function TrashView({ noun, retentionDays, items, onRestore, onDelete, onEmpty }: TrashViewProps) {
  const [pending, setPending] = useState<Pending | null>(null);

  function confirm(current: Pending) {
    setPending(null);
    if (current.kind === "restore") onRestore(current.entry.id);
    else if (current.kind === "delete") onDelete(current.entry.id);
    else onEmpty();
  }

  return (
    <section aria-label="垃圾桶" className="mt-4">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm">已刪除的{noun}保留 {retentionDays} 天，到期自動永久刪除。</p>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => setPending({ kind: "empty" })}
            className="min-h-10 shrink-0 rounded-xl border-[3px] border-red-700 bg-white px-3 text-sm font-bold text-red-700"
          >
            清空
          </button>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="mt-8 text-center text-sm">垃圾桶是空的</p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {items.map((entry) => (
            <li
              key={entry.id}
              className={cn(cardClassName, "flex items-center gap-2 !rounded-xl !p-2 !pl-3 !shadow-[2px_2px_0_var(--foreground)]")}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-bold">
                  {entry.label ? (
                    <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs">
                      {entry.label}
                    </span>
                  ) : null}
                  <span className="min-w-0 break-words">{entry.title}</span>
                </span>
                <span className="block text-xs opacity-75">還剩 {entry.daysLeft} 天</span>
              </span>
              <button
                type="button"
                aria-label="還原"
                onClick={() => setPending({ kind: "restore", entry })}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-mint"
              >
                <RotateCcw size={18} />
              </button>
              <button
                type="button"
                aria-label="永久刪除"
                onClick={() => setPending({ kind: "delete", entry })}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl border-[3px] border-red-700 bg-white text-red-700"
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent>
          {pending ? (
            <>
              <DialogHeader title={confirmTitle(pending, noun)} />
              <DialogBody>
                <p className="text-sm">{confirmMessage(pending, noun)}</p>
              </DialogBody>
              <DialogFooter>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  className="min-h-11 flex-1 rounded-xl border-[3px] border-foreground bg-white font-bold"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => confirm(pending)}
                  className={`min-h-11 flex-1 rounded-xl border-[3px] font-bold ${
                    pending.kind === "restore" ? "border-foreground bg-mint" : "border-red-700 bg-red-700 text-white"
                  }`}
                >
                  {pending.kind === "restore" ? "還原" : pending.kind === "delete" ? "永久刪除" : "清空"}
                </button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function confirmTitle(pending: Pending, noun: string): string {
  if (pending.kind === "restore") return `還原這個${noun}？`;
  if (pending.kind === "delete") return `永久刪除這個${noun}？`;
  return "清空垃圾桶？";
}

function confirmMessage(pending: Pending, noun: string): string {
  if (pending.kind === "restore") return `「${pending.entry.title}」會回到${noun}清單。`;
  if (pending.kind === "delete") return `「${pending.entry.title}」刪除後無法復原。`;
  return `垃圾桶內所有${noun}都會永久刪除，無法復原。`;
}
