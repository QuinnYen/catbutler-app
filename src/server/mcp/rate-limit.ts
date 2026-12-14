import type { Scope } from "@/schemas/oauth";

/** 每個授權、每分鐘的 tool 呼叫上限。實例記憶體內計數：maxInstances 為 2，實際上限最多約兩倍，個人用途足夠。 */
export const RATE_LIMITS: Readonly<Record<Scope, number>> = { read: 60, write: 30 };

const WINDOW_MS = 60_000;
const MAX_TRACKED = 1000;

interface Window {
  start: number;
  count: number;
}

const windows = new Map<string, Window>();

export type RateDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** 取用一次額度（固定視窗）。 */
export function takeRateToken(grantId: string, scope: Scope, now: number = Date.now()): RateDecision {
  if (windows.size > MAX_TRACKED) {
    for (const [key, window] of windows) if (now - window.start >= WINDOW_MS) windows.delete(key);
  }
  const key = `${grantId}:${scope}`;
  const current = windows.get(key);
  if (current === undefined || now - current.start >= WINDOW_MS) {
    windows.set(key, { start: now, count: 1 });
    return { allowed: true };
  }
  if (current.count >= RATE_LIMITS[scope]) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.start + WINDOW_MS - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true };
}

/** 測試用。 */
export function resetRateLimits(): void {
  windows.clear();
}
