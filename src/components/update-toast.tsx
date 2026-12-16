"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { getStale, markStale, subscribeStale } from "@/lib/version-store";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(subscribeStale, getStale, () => false);
}

/**
 * 註冊 service worker（/sw.js，內容隨建置版本變動）並偵測新版：
 * 回到前景、網路恢復、開著時每 5 分鐘向伺服器比對。新版安裝完會停在「等待」，
 * 底部提示「有新版本可用」，按「更新」才啟用新版並重新載入。
 * 第一次安裝（還沒有舊版控制頁面）不提示。
 */
export function UpdateToast() {
  const stale = useUpdateAvailable();
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    function watch(registration: ServiceWorkerRegistration) {
      if (registration.waiting) markStale();
      const onUpdateFound = () => {
        const installing = registration.installing;
        installing?.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) markStale();
        });
      };
      registration.addEventListener("updatefound", onUpdateFound);
      cleanups.push(() => registration.removeEventListener("updatefound", onUpdateFound));
    }

    void navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        watch(registration);
        const check = () => void registration.update().catch(() => undefined); // 離線或網路慢就下次再問
        const onVisible = () => {
          if (document.visibilityState === "visible") check();
        };
        const timer = window.setInterval(check, CHECK_INTERVAL_MS);
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", check);
        cleanups.push(() => {
          window.clearInterval(timer);
          document.removeEventListener("visibilitychange", onVisible);
          window.removeEventListener("online", check);
        });
      });

    return () => {
      cancelled = true;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);

  function applyUpdate() {
    const waiting = registrationRef.current?.waiting;
    if (!waiting) {
      window.location.reload();
      return;
    }
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
      once: true,
    });
    waiting.postMessage("SKIP_WAITING");
  }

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
          onClick={applyUpdate}
          className="min-h-10 rounded-xl bg-lemon px-4 font-black text-foreground"
        >
          更新
        </button>
      </div>
    </div>
  );
}
