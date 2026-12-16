"use client";

import { useEffect, useState } from "react";
import { todayTaipei } from "@/lib/date";

/** Asia/Taipei 的今天；頁面回到前景時重新計算（跨過午夜後換日），不另外跑計時器。 */
export function useToday(): string {
  const [today, setToday] = useState(() => todayTaipei());
  useEffect(() => {
    const refresh = () => setToday(todayTaipei());
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return today;
}
