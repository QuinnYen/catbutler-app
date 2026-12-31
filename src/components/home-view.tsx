"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth-provider";
import { doneDatesOf, useDailyData } from "@/components/daily-data";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserMenu } from "@/components/user-menu";
import { isDue } from "@/lib/daily-calc";
import { todayTaipei } from "@/lib/date";
import { getDb } from "@/lib/firebase";
import { subscribeTodos } from "@/lib/todo-store";
import { visibleTodos } from "@/lib/todo-view";
import { useToday } from "@/lib/use-today";
import { useTrips } from "@/lib/use-trips";
import type { AppUser, UserDoc } from "@/schemas/user";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface HomeViewProps {
  user: AppUser;
  profile: UserDoc;
}

interface TileProps {
  title: string;
  /** 沒有網址代表還沒開放。 */
  href?: string;
  color: string;
  className?: string;
  children: ReactNode;
}

const tileClass =
  cn(cardClassName, "flex flex-col !rounded-3xl p-4 !shadow-[5px_5px_0_var(--foreground)] text-left");

function Tile({ title, href, color, className = "", children }: TileProps) {
  const body = (
    <>
      <b className="text-2xl font-black leading-tight">{title}</b>
      <span className="mt-auto pt-3 text-sm font-bold">{children}</span>
    </>
  );
  if (!href) {
    return (
      <div className={cn(tileClass, color, className)} aria-disabled="true">
        {body}
      </div>
    );
  }
  return (
    <Link
      href={href}
      className={cn(
        tileClass,
        color,
        className,
        "transition-[transform,box-shadow] hover:translate-x-[3px] hover:translate-y-[3px] hover:!shadow-[2px_2px_0_var(--foreground)]",
      )}
    >
      {body}
    </Link>
  );
}

/** 今天要做的待辦數（含逾期）。 */
function useTodayCount(uid: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(
    () =>
      subscribeTodos(
        getDb(),
        uid,
        (todos) => setCount(visibleTodos(todos, "today", { kind: "all" }, todayTaipei()).length),
        () => setCount(null),
      ),
    [uid],
  );
  return count;
}

/** 今天要做的每日項目：已打卡與總數。 */
function useDailyProgress(uid: string): { done: number; total: number } | null {
  const { data } = useDailyData(uid);
  const today = useToday();
  if (data === null) return null;
  const due = data.dailies.filter((d) => d.purgeAt === null && isDue(d, today));
  return { done: due.filter((d) => doneDatesOf(data, d.id).has(today)).length, total: due.length };
}

/** 旅程數（不含垃圾桶）。 */
function useTripCount(uid: string): number | null {
  const { trips } = useTrips(uid);
  return trips === null ? null : trips.filter((t) => t.purgeAt === null).length;
}

export function HomeView({ user, profile }: HomeViewProps) {
  const { signOut } = useAuth();
  const todayCount = useTodayCount(user.uid);
  const dailyProgress = useDailyProgress(user.uid);
  const tripCount = useTripCount(user.uid);

  return (
    <div className="safe-px safe-pt safe-pb min-h-dvh bg-home">
      <div className="mx-auto max-w-2xl">
        <header className={cn(cardClassName, "flex items-center gap-3 !rounded-3xl p-3 !shadow-[5px_5px_0_var(--foreground)]")}>
          <Avatar>
            {user.photoURL ? <AvatarImage src={user.photoURL} alt="" referrerPolicy="no-referrer" /> : null}
            <AvatarFallback>{(user.displayName ?? user.email ?? "?").slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-black">{user.displayName ?? user.email}</p>
            <p className="truncate text-sm opacity-75">@{profile.handle}</p>
          </div>
          <UserMenu onSignOut={signOut} />
        </header>

        <h1 className="mb-4 mt-6 text-3xl font-black leading-tight text-white">
          {todayCount === null || todayCount === 0 ? "今天沒有待辦" : `今天有 ${todayCount} 件事`}
        </h1>

        <div className="grid grid-cols-2 gap-3.5">
          <Tile title="待辦清單" href="/app/todos" color="bg-todo" className="row-span-2 min-h-56">
            <strong className="block text-5xl font-black leading-none">{todayCount ?? "–"}</strong>
            件今天要處理
          </Tile>
          <Tile title="每日項目" href="/app/dailies" color="bg-daily text-white" className="min-h-28">
            {dailyProgress === null ? "–" : dailyProgress.total === 0 ? "今天沒有要做的" : `今天 ${dailyProgress.done} / ${dailyProgress.total}`}
          </Tile>
          <Tile title="旅程規劃" href="/app/trips" color="bg-trip text-white" className="min-h-28">
            {tripCount === null ? "–" : tripCount === 0 ? "還沒有旅程" : `${tripCount} 個旅程`}
          </Tile>
          <Tile title="制縣等級" color="bg-salmon" className="col-span-2 min-h-28">
            即將推出
          </Tile>
        </div>
      </div>
    </div>
  );
}
