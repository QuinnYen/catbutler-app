"use client";

import { useEffect, useMemo, useState } from "react";
import { addDays, STREAK_WINDOW_DAYS } from "@/lib/daily-calc";
import { todayTaipei } from "@/lib/date";
import { subscribeDailies, subscribeDailyLogs } from "@/lib/daily-store";
import { getDb } from "@/lib/firebase";
import type { Daily, DailyLogDoc } from "@/schemas/daily";

export interface DailyData {
  dailies: Daily[];
  /** dailyId → 已打卡的日期。只含最近 STREAK_WINDOW_DAYS 天。 */
  doneDates: ReadonlyMap<string, ReadonlySet<string>>;
}

const NO_DATES: ReadonlySet<string> = new Set();

export function doneDatesOf(data: DailyData, dailyId: string): ReadonlySet<string> {
  return data.doneDates.get(dailyId) ?? NO_DATES;
}

/** 常駐監聽每日項目與近期打卡；兩者都到齊前回傳 data 為 null。 */
export function useDailyData(uid: string): { data: DailyData | null; error: string | null } {
  const [dailies, setDailies] = useState<Daily[] | null>(null);
  const [logs, setLogs] = useState<DailyLogDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = getDb();
    const onError = () => setError("讀取失敗，請重新整理頁面");
    const since = addDays(todayTaipei(), -STREAK_WINDOW_DAYS);
    const stopDailies = subscribeDailies(db, uid, setDailies, onError);
    const stopLogs = subscribeDailyLogs(db, uid, since, setLogs, onError);
    return () => {
      stopDailies();
      stopLogs();
    };
  }, [uid]);

  const data = useMemo<DailyData | null>(() => {
    if (dailies === null || logs === null) return null;
    const doneDates = new Map<string, Set<string>>();
    for (const log of logs) {
      const dates = doneDates.get(log.dailyId) ?? new Set<string>();
      dates.add(log.date);
      doneDates.set(log.dailyId, dates);
    }
    return { dailies, doneDates };
  }, [dailies, logs]);

  return { data, error };
}
