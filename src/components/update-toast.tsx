"use client";

import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { BUILD_ID } from "@/lib/build-id";
import { getStale, markStale, subscribeStale } from "@/lib/version-store";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

const versionResponseSchema = z.object({ version: z.string() });

async function fetchLiveVersion(): Promise<string | null> {
  try {
    const response = await fetch("/api/version", { cache: "no-store" });
    if (!response.ok) return null;
    return versionResponseSchema.parse(await response.json()).version;
  } catch {
    return null; // 離線或網路慢就下次再問
  }
}

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(subscribeStale, getStale, () => false);
}

/**
 * 偵測新版本：回到前景、網路恢復、開著時每 5 分鐘問一次伺服器正在跑的版本號，
 * 與這個頁面載入時的版本號不同就在底部提示，按「更新」才重新載入。
 */
export function UpdateToast() {
  const stale = useUpdateAvailable();

  useEffect(() => {
    if (stale) return;
    let cancelled = false;
    async function check() {
      const live = await fetchLiveVersion();
      if (!cancelled && live !== null && live !== BUILD_ID) markStale();
    }
    function onVisible() {
      if (document.visibilityState === "visible") void check();
    }
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
    };
  }, [stale]);

  if (!stale) return null;
  return (
    <div className="safe-px pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div
        role="status"
        className="pointer-events-auto mx-auto flex max-w-2xl items-center gap-3 rounded-2xl border-[3px] border-foreground bg-foreground p-2 pl-4 text-sm font-bold text-white"
      >
        <span className="flex-1">有新版本可用</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-10 rounded-xl bg-lemon px-4 font-black text-foreground"
        >
          更新
        </button>
      </div>
    </div>
  );
}
