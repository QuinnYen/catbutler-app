"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { doneDatesOf, useDailyData } from "@/components/daily-data";
import { DailyDetail } from "@/components/daily-detail";
import { DailyEditor } from "@/components/daily-editor";
import { DailyRow } from "@/components/daily-row";
import { Ellipsis, ArrowUpDown, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { SortableDailyList } from "@/components/sortable-daily-list";
import { TrashView } from "@/components/trash-view";
import { useUpdateAvailable } from "@/components/update-toast";
import { isDue, sortDailies, weekdayChar, weekdayOf } from "@/lib/daily-calc";
import { deleteDaily, emptyDailyTrash, restoreDaily, setDailyDone, setDailyOrders } from "@/lib/daily-store";
import { getDb } from "@/lib/firebase";
import { reorderedOrders, trashDaysLeft, trashedItems } from "@/lib/todo-view";
import { useToday } from "@/lib/use-today";
import type { Daily } from "@/schemas/daily";
import { TRASH_DAYS } from "@/schemas/todo-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface DailyBoardProps {
  uid: string;
}

type Screen = { kind: "main" } | { kind: "detail"; id: string } | { kind: "trash" };
type EditorState = { mode: "new" } | { mode: "edit"; id: string };

const ICON_BUTTON =
  "flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground bg-white shadow-[3px_3px_0_var(--foreground)]";
const BACK_BUTTON = cn(buttonVariants(), "flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]");

function todayHeading(today: string): string {
  return `今天（${Number(today.slice(5, 7))}/${Number(today.slice(8))} 週${weekdayChar(weekdayOf(today))}）`;
}

export function DailyBoard({ uid }: DailyBoardProps) {
  const { data, error: loadError } = useDailyData(uid);
  const today = useToday();
  const updateAvailable = useUpdateAvailable();
  const [rawScreen, setScreen] = useState<Screen>({ kind: "main" });
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [reordering, setReordering] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // 垃圾桶「已過期」的判斷以載入頁面的時間為準（同待辦）；TTL 本來就最多晚一天才刪。
  const [loadedAt] = useState(() => Date.now());
  const active = useMemo(() => sortDailies((data?.dailies ?? []).filter((d) => d.purgeAt === null)), [data]);
  const trashed = useMemo(() => trashedItems(data?.dailies ?? [], loadedAt), [data, loadedAt]);
  const dueToday = useMemo(() => active.filter((d) => isDue(d, today)), [active, today]);
  const notDueToday = useMemo(() => active.filter((d) => !isDue(d, today)), [active, today]);

  const detailDaily = rawScreen.kind === "detail" ? (active.find((d) => d.id === rawScreen.id) ?? null) : null;
  const screen: Screen = rawScreen.kind === "detail" && detailDaily === null ? { kind: "main" } : rawScreen;
  const editingDaily = editor?.mode === "edit" ? (active.find((d) => d.id === editor.id) ?? null) : null;
  const editorOpen = editor?.mode === "new" || (editor?.mode === "edit" && editingDaily !== null);

  const datesOf = (dailyId: string): ReadonlySet<string> => (data ? doneDatesOf(data, dailyId) : new Set());
  const doneCount = dueToday.filter((d) => datesOf(d.id).has(today)).length;
  const total = dueToday.length;

  function fail(message: string) {
    setActionError(message);
  }

  function handleToggleToday(daily: Daily) {
    setActionError(null);
    setDailyDone(getDb(), uid, daily.id, today, !datesOf(daily.id).has(today)).catch(() =>
      fail("更新失敗，已還原，請再試一次"),
    );
  }

  function handleToggleDate(daily: Daily, date: string, done: boolean) {
    setActionError(null);
    setDailyDone(getDb(), uid, daily.id, date, done).catch(() => fail("更新失敗，已還原，請再試一次"));
  }

  function handleReorder(orderedIds: string[]) {
    setActionError(null);
    const changed = reorderedOrders(orderedIds, new Map(active.map((d) => [d.id, d.order])));
    if (changed.length === 0) return;
    setDailyOrders(getDb(), uid, changed).catch(() => fail("排序失敗，已還原，請再試一次"));
  }

  function openDetail(daily: Daily) {
    setActionError(null);
    setScreen({ kind: "detail", id: daily.id });
  }

  function header() {
    if (screen.kind === "detail" && detailDaily) {
      return (
        <header className="flex items-center gap-3">
          <button type="button" onClick={() => setScreen({ kind: "main" })} className={BACK_BUTTON}>
            ‹ 返回
          </button>
          <h1 className="min-w-0 flex-1 break-words text-2xl font-black leading-tight">{detailDaily.title}</h1>
          <Button variant="brand"
            type="button"
            onClick={() => setEditor({ mode: "edit", id: detailDaily.id })}
            className="rounded-full"
>
            編輯
          </Button>
        </header>
      );
    }
    if (screen.kind === "trash") {
      return (
        <header className="flex items-center gap-3">
          <button type="button" onClick={() => setScreen({ kind: "main" })} className={BACK_BUTTON}>
            ‹ 返回
          </button>
          <h1 className="flex-1 text-2xl font-black">垃圾桶</h1>
        </header>
      );
    }
    return (
      <header className="flex items-center gap-2">
        <Link href="/app" className={BACK_BUTTON}>
          ‹ 首頁
        </Link>
        <h1 className="min-w-0 flex-1 whitespace-nowrap text-2xl font-black">每日項目</h1>
        <button
          type="button"
          aria-label={reordering ? "排序中，點一下結束" : "調整順序"}
          aria-pressed={reordering}
          title={reordering ? "按住右側三槓拖曳排序" : "調整順序"}
          onClick={() => setReordering(!reordering)}
          className={`flex size-11 shrink-0 items-center justify-center rounded-xl border-[3px] border-foreground shadow-[3px_3px_0_var(--foreground)] ${
            reordering ? "bg-lemon" : "bg-white"
          }`}
        >
          <ArrowUpDown size={20} />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="更多" className={ICON_BUTTON}>
              <Ellipsis size={20} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onSelect={() => {
                setReordering(false);
                setScreen({ kind: "trash" });
              }}
            >
              <Trash2 size={20} />
              垃圾桶
              {trashed.length > 0 ? (
                <span className="ml-auto rounded-full border-2 border-foreground bg-lemon px-2 text-xs">{trashed.length}</span>
              ) : null}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    );
  }

  const ready = !loadError && data !== null;

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      {header()}

      {loadError ? <p className="mt-6 text-sm font-bold text-red-700">{loadError}</p> : null}
      {!loadError && data === null ? <p className="mt-6 text-sm">載入每日項目中…</p> : null}
      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      {ready && screen.kind === "trash" ? (
        <TrashView
          noun="每日項目"
          retentionDays={TRASH_DAYS}
          items={trashed.map((daily) => ({ id: daily.id, title: daily.title, daysLeft: trashDaysLeft(daily, loadedAt) }))}
          onRestore={(id) => {
            setActionError(null);
            restoreDaily(getDb(), uid, id).catch(() => fail("還原失敗，已復原，請再試一次"));
          }}
          onDelete={(id) => {
            setActionError(null);
            deleteDaily(getDb(), uid, id).catch(() => fail("刪除失敗，請檢查網路後再試一次"));
          }}
          onEmpty={() => {
            setActionError(null);
            emptyDailyTrash(getDb(), uid, trashed.map((d) => d.id)).catch(() => fail("清空失敗，請檢查網路後再試一次"));
          }}
        />
      ) : null}

      {ready && screen.kind === "detail" && detailDaily ? (
        <DailyDetail
          daily={detailDaily}
          doneDates={datesOf(detailDaily.id)}
          today={today}
          onToggleDate={handleToggleDate}
        />
      ) : null}

      {ready && screen.kind === "main" ? (
        <section className="mt-4" aria-label="每日項目">
          {reordering ? (
            <>
              <p className="text-sm font-bold">按住右側三槓拖曳調整順序，完成後再按一次排序鈕。</p>
              <SortableDailyList dailies={active} doneDatesOf={datesOf} today={today} onOpen={openDetail} onReorder={handleReorder} />
            </>
          ) : (
            <>
              <Card className="!rounded-3xl !bg-mint p-4 !shadow-[5px_5px_0_var(--foreground)]">
                <p className="text-sm font-bold">{todayHeading(today)}</p>
                <p className="text-4xl font-black leading-tight">
                  {doneCount} / {total}
                </p>
                <p className="text-xs font-bold opacity-80">
                  {total === 0 ? "今天沒有要做的項目" : doneCount === total ? "今天全部完成" : `還差 ${total - doneCount} 項`}
                </p>
                <div className="mt-2 h-3.5 overflow-hidden rounded-full border-[3px] border-foreground bg-white" aria-hidden="true">
                  <div
                    className={`h-full bg-brand ${doneCount > 0 ? "border-r-[3px] border-foreground" : ""}`}
                    style={{ width: total === 0 ? "0%" : `${(doneCount / total) * 100}%` }}
                  />
                </div>
              </Card>

              {active.length === 0 ? (
                <p className="mt-8 text-center text-sm">還沒有每日項目，按「新增」建立第一個</p>
              ) : null}

              {dueToday.length > 0 ? (
                <ul className="mt-4 grid gap-2.5">
                  {dueToday.map((daily) => (
                    <DailyRow
                      key={daily.id}
                      daily={daily}
                      doneDates={datesOf(daily.id)}
                      today={today}
                      onToggle={handleToggleToday}
                      onOpen={openDetail}
                    />
                  ))}
                </ul>
              ) : null}

              {notDueToday.length > 0 ? (
                <>
                  <h2 className="mb-1 mt-6 text-sm font-black">今天沒有排程</h2>
                  <ul className="grid gap-2.5">
                    {notDueToday.map((daily) => (
                      <DailyRow key={daily.id} daily={daily} doneDates={datesOf(daily.id)} today={today} onOpen={openDetail} />
                    ))}
                  </ul>
                </>
              ) : null}
              <div className="h-24" aria-hidden="true" />

              <div className="safe-px pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20">
                <div className={`mx-auto flex max-w-2xl justify-end ${updateAvailable ? "mb-[4.5rem]" : ""}`}>
                  <Button variant="brand"
                    type="button"
                    onClick={() => setEditor({ mode: "new" })}
                    className="pointer-events-auto !min-h-14 rounded-full px-5 text-base font-black shadow-[4px_4px_0_var(--foreground)]"
>
                    ＋ 新增
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}

      <Dialog open={editorOpen} onOpenChange={(open) => !open && setEditor(null)}>
        <DialogContent>
          {editorOpen ? (
            <DailyEditor
              key={editingDaily?.id ?? "new"}
              uid={uid}
              daily={editingDaily}
              today={today}
              onDone={() => setEditor(null)}
              onFail={fail}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
