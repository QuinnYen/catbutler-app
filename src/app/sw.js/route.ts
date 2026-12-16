import { BUILD_ID } from "@/lib/build-id";

/**
 * Service worker 腳本。內容隨每次建置的版本號改變，瀏覽器比對位元組不同就視為新版，
 * 新版安裝後等待，使用者按「更新」才啟用（見 update-toast.tsx）。
 *
 * 只處理兩類請求，其餘（API、OAuth、MCP、RSC、Firebase）一律不攔截：
 * - /_next/static/：檔名含雜湊，快取優先。
 * - /app 與 /app/* 的頁面導覽：先回快取的外殼，同時背景向伺服器更新。
 *   外殼是靜態頁、不含使用者資料；伺服器（proxy.ts）若回導向（未登入或 session 過期），
 *   就丟掉該頁快取，下次直接走伺服器，使用者資料仍只存在 Firestore 的 IndexedDB 快取。
 */
const script = `
const CACHE = "catbutler-${BUILD_ID}";

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") void self.skipWaiting();
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function revalidate(cache, key, request) {
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(key, response.clone());
  } else {
    await cache.delete(key);
  }
  return response;
}

async function appShell(event, key) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  if (!hit) return revalidate(cache, key, event.request);
  event.waitUntil(revalidate(cache, key, event.request).catch(() => undefined));
  return hit;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  } else if (
    request.mode === "navigate" &&
    (url.pathname === "/app" || url.pathname.startsWith("/app/"))
  ) {
    event.respondWith(appShell(event, url.pathname));
  }
});
`;

export const dynamic = "force-dynamic";

export function GET(): Response {
  return new Response(script, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
