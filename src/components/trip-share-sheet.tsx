"use client";

import { useState } from "react";
import { DialogBody, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { updateSharing, type SharingChange } from "@/lib/trip-share-client";
import type { Trip } from "@/schemas/trip";
import { SHARE_GRACE_DAYS, VISIBILITY_LABEL, type Visibility } from "@/schemas/trip-input";

interface TripShareSheetProps {
  trip: Trip;
  onClose: () => void;
}

const OPTIONS: ReadonlyArray<{ value: Visibility; label: string; hint: string }> = [
  { value: "private", label: VISIBILITY_LABEL.private, hint: "只有你看得到。" },
  { value: "unlisted", label: VISIBILITY_LABEL.unlisted, hint: "知道連結的人看得到，搜尋引擎不會收錄。" },
  { value: "public", label: VISIBILITY_LABEL.public, hint: "任何人都看得到，搜尋引擎可以收錄。" },
];

/** 分享設定：變更都經伺服器 API，旅程文件更新後由即時監聽帶回畫面。 */
export function TripShareSheet({ trip, onClose }: TripShareSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const shared = trip.visibility !== "private";
  const url = shared && trip.shareId !== null ? `${window.location.origin}/t/${trip.shareId}` : null;

  async function apply(change: SharingChange) {
    setBusy(true);
    setError(null);
    try {
      await updateSharing(trip.id, change);
    } catch (e) {
      setError(e instanceof Error ? e.message : "設定失敗，請再試一次");
    } finally {
      setBusy(false);
      setConfirmPublic(false);
      setConfirmRegenerate(false);
    }
  }

  function choose(value: Visibility) {
    if (value === trip.visibility) return;
    if (value === "public") {
      setConfirmPublic(true);
      return;
    }
    void apply({ visibility: value });
  }

  async function copy() {
    if (url === null) return;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <DialogHeader title="分享" onClose={onClose} />
      <DialogBody>
        <div role="radiogroup" aria-label="分享方式" className="grid gap-2">
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={trip.visibility === option.value}
              disabled={busy}
              onClick={() => choose(option.value)}
              className={`rounded-xl border-[3px] border-foreground px-3 py-2 text-left ${trip.visibility === option.value ? "bg-brand shadow-[3px_3px_0_var(--foreground)]" : "bg-white"}`}
            >
              <span className="block font-black">{option.label}</span>
              <span className="block text-sm">{option.hint}</span>
            </button>
          ))}
        </div>

        {confirmPublic ? (
          <div className="neo-box mt-3 !rounded-2xl bg-white p-3">
            <p className="text-sm font-bold">公開後，任何人都能搜尋到這個旅程。確定要公開嗎？</p>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="neo-btn" onClick={() => setConfirmPublic(false)}>
                取消
              </button>
              <button type="button" disabled={busy} className="neo-btn bg-brand" onClick={() => void apply({ visibility: "public" })}>
                公開
              </button>
            </div>
          </div>
        ) : null}

        {url !== null ? (
          <div className="mt-4">
            <p className="text-xs font-bold">分享連結</p>
            <div className="mt-1 flex gap-2">
              <input readOnly value={url} aria-label="分享連結" onFocus={(e) => e.currentTarget.select()} className="neo-field min-w-0 flex-1" />
              <button type="button" onClick={() => void copy()} className="neo-btn bg-brand shadow-[3px_3px_0_var(--foreground)]">
                {copied ? "已複製" : "複製"}
              </button>
            </div>
          </div>
        ) : null}

        {shared ? (
          <label className="mt-4 flex items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={trip.showCosts}
              disabled={busy}
              onChange={(e) => void apply({ showCosts: e.target.checked })}
              className="size-5 accent-foreground"
            />
            顯示費用（訂位代號與住宿地址永遠不公開）
          </label>
        ) : null}

        {shared ? (
          confirmRegenerate ? (
            <div className="neo-box mt-4 !rounded-2xl bg-white p-3">
              <p className="text-sm font-bold">舊連結會立刻失效，拿到舊連結的人會看到「該旅程已消失在虛空」。</p>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="neo-btn" onClick={() => setConfirmRegenerate(false)}>
                  取消
                </button>
                <button type="button" disabled={busy} className="neo-btn border-red-700 text-red-700" onClick={() => void apply({ regenerate: true })}>
                  重新產生
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmRegenerate(true)} className="mt-4 min-h-11 rounded-xl px-1 text-sm font-black text-red-700">
              重新產生連結
            </button>
          )
        ) : trip.shareId !== null ? (
          <p className="mt-4 text-sm">
            連結已關閉，保留 {SHARE_GRACE_DAYS} 天：期間重新開啟是同一條連結，之後會刪除，再開啟會產生新連結。
          </p>
        ) : null}

        {error ? <p className="mt-3 text-sm font-bold text-red-700">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="neo-btn">
          完成
        </button>
      </DialogFooter>
    </>
  );
}
