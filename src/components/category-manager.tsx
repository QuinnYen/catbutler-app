"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ListEditor } from "@/components/list-editor";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { todayTaipei } from "@/lib/date";
import { getDb } from "@/lib/firebase";
import { subscribeLists, subscribeTodos } from "@/lib/todo-store";
import { visibleTodos } from "@/lib/todo-view";
import type { Todo, TodoList } from "@/schemas/todo";
import { Button, buttonVariants } from "@/components/ui/button";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface CategoryManagerProps {
  uid: string;
}

/** 彈窗：新增分類，或編輯（改名、刪除）指定分類。 */
type SheetState = { mode: "new" } | { mode: "edit"; id: string };

/** 管理分類頁：新增、改名、刪除。待辦頁的分類下拉只負責篩選。 */
export function CategoryManager({ uid }: CategoryManagerProps) {
  const [todos, setTodos] = useState<Todo[] | null>(null);
  const [lists, setLists] = useState<TodoList[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);

  // 待辦也要常駐監聽：deleteList 靠本機快取找出分類內的待辦，移回未分類。
  useEffect(() => {
    const db = getDb();
    const onError = () => setLoadError("讀取失敗，請重新整理頁面");
    const unsubTodos = subscribeTodos(db, uid, setTodos, onError);
    const unsubLists = subscribeLists(db, uid, setLists, onError);
    return () => {
      unsubTodos();
      unsubLists();
    };
  }, [uid]);

  const sorted = useMemo(
    () => (lists ?? []).toSorted((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis()),
    [lists],
  );
  const openCounts = useMemo(() => {
    const today = todayTaipei();
    const counts = new Map<string, number>();
    for (const list of sorted) {
      counts.set(list.id, visibleTodos(todos ?? [], "all", { kind: "list", id: list.id }, today).length);
    }
    return counts;
  }, [todos, sorted]);

  const editing = sheet?.mode === "edit" ? (sorted.find((list) => list.id === sheet.id) ?? null) : null;
  const sheetOpen = sheet?.mode === "new" || (sheet?.mode === "edit" && editing !== null);
  const ready = !loadError && todos !== null && lists !== null;

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      <header className="flex items-center gap-3">
        <Link
          href="/app/todos"
          className={cn(buttonVariants(), "flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]")}
        >
          ‹ 返回
        </Link>
        <h1 className="flex-1 text-2xl font-black">管理分類</h1>
      </header>

      {loadError ? <p className="mt-6 text-sm font-bold text-red-700">{loadError}</p> : null}
      {!loadError && !ready ? <p className="mt-6 text-sm">載入分類中…</p> : null}
      {actionError ? <p className="mt-3 text-sm font-bold text-red-700">{actionError}</p> : null}

      {ready ? (
        <section className="mt-4" aria-label="分類">
          {sorted.length === 0 ? (
            <p className="mt-8 text-center text-sm">還沒有分類，按「新增分類」建立第一個</p>
          ) : (
            <ul className="grid gap-2.5">
              {sorted.map((list) => (
                <li key={list.id} className={cn(cardClassName, "!rounded-2xl !shadow-[3px_3px_0_var(--foreground)]")}>
                  <button
                    type="button"
                    onClick={() => setSheet({ mode: "edit", id: list.id })}
                    className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1 break-words font-bold">{list.name}</span>
                    <span className="shrink-0 rounded-full border-2 border-foreground bg-lemon px-2 text-xs font-bold">
                      {openCounts.get(list.id) ?? 0} 項未完成
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button variant="brand"
            type="button"
            onClick={() => setSheet({ mode: "new" })}
            className="mt-4 w-full"
>
            ＋ 新增分類
          </Button>
        </section>
      ) : null}

      <Dialog open={sheetOpen} onOpenChange={(open) => !open && setSheet(null)}>
        <DialogContent>
          {sheetOpen ? (
            <ListEditor
              key={editing?.id ?? "new"}
              uid={uid}
              list={editing}
              onFail={setActionError}
              onDone={() => setSheet(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
