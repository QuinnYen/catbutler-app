"use client";

import { useState, type FormEvent } from "react";
import { getDb } from "@/lib/firebase";
import { HandleTakenError, claimHandle } from "@/lib/user-store";
import { handleSchema } from "@/schemas/handle";

interface HandleFormProps {
  uid: string;
  currentHandle: string | null;
  submitLabel: string;
  onDone?: () => void;
}

export function HandleForm({ uid, currentHandle, submitLabel, onDone }: HandleFormProps) {
  const [value, setValue] = useState(currentHandle ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const parsed = handleSchema.safeParse(value);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "格式不正確");
      return;
    }
    setSaving(true);
    try {
      await claimHandle(getDb(), uid, parsed.data);
      onDone?.();
    } catch (err) {
      setError(err instanceof HandleTakenError ? "這個名稱已被使用" : "儲存失敗，請再試一次");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="handle">
        帳號名稱（公開頁網址用）
      </label>
      <input
        id="handle"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        placeholder="例如 cat_lover"
        className="min-h-11 w-full rounded-xl border border-foreground/20 bg-transparent px-3"
      />
      <p className="text-xs opacity-60">3–20 個英文字母、數字或底線，不分大小寫。</p>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={saving}
        className="min-h-11 w-full rounded-xl bg-brand px-4 font-medium text-white disabled:opacity-60"
      >
        {saving ? "儲存中…" : submitLabel}
      </button>
    </form>
  );
}
