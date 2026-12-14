/** 「有新版本」的旗標，由 UpdateToast 設定，待辦頁讀它來讓浮動按鈕讓位。 */
let stale = false;
const listeners = new Set<() => void>();

export function subscribeStale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getStale(): boolean {
  return stale;
}

export function markStale(): void {
  if (stale) return;
  stale = true;
  listeners.forEach((listener) => listener());
}
