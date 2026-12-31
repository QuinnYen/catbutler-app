"use client";

import { useEffect, useState } from "react";
import { getDb } from "@/lib/firebase";
import { subscribeTrips } from "@/lib/trip-store";
import type { Trip } from "@/schemas/trip";

/** 常駐監聽全部旅程（含垃圾桶內的）；載入前 trips 為 null。 */
export function useTrips(uid: string): { trips: Trip[] | null; error: string | null } {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => subscribeTrips(getDb(), uid, setTrips, () => setError("讀取失敗，請重新整理頁面")),
    [uid],
  );

  return { trips, error };
}
