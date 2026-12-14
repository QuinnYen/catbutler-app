import type { SortMode } from "@/lib/todo-view";

const KEY = "catbutler.todoSort";
const EVENT = "catbutler:todoSort";

/** 排序方式只是這台裝置的顯示偏好，存在 localStorage，不進資料庫。 */
export function readSortMode(): SortMode {
  try {
    return window.localStorage.getItem(KEY) === "manual" ? "manual" : "date";
  } catch {
    return "date";
  }
}

export function writeSortMode(mode: SortMode): void {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // 無痕模式等情況存不進去，這次維持原狀即可
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeSortMode(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
