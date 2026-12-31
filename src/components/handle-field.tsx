"use client";

import { useState } from "react";
import { getDb } from "@/lib/firebase";
import { HandleTakenError, claimHandle } from "@/lib/user-store";
import { handleSchema } from "@/schemas/handle";
import { Input } from "@/components/ui/input";

interface HandleFieldProps {
  uid: string;
  handle: string;
}

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

/** 設定頁的帳號名稱：直接在輸入框改，離開輸入框或按 Enter 就自動儲存。 */
export function HandleField({ uid, handle }: HandleFieldProps) {
  const [value, setValue] = useState(handle);
  const [saved, setSaved] = useState(handle);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function save() {
    if (status.kind === "saving") return;
    const parsed = handleSchema.safeParse(value);
    if (!parsed.success) {
      setStatus({ kind: "error", message: parsed.error.issues[0]?.message ?? "格式不正確" });
      return;
    }
    if (parsed.data === saved) {
      setValue(saved);
      setStatus({ kind: "idle" });
      return;
    }
    setStatus({ kind: "saving" });
    try {
      await claimHandle(getDb(), uid, parsed.data);
      setSaved(parsed.data);
      setValue(parsed.data);
      setStatus({ kind: "saved" });
    } catch (err) {
      setStatus({ kind: "error", message: err instanceof HandleTakenError ? "這個名稱已被使用" : "儲存失敗，請再試一次" });
    }
  }

  return (
    <div>
      <label className="block text-sm" htmlFor="handle">
        帳號名稱
      </label>
      <div className="mt-1 flex items-center gap-2">
        <span className="font-bold">@</span>
        <Input
          id="handle"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setStatus({ kind: "idle" });
          }}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="例如 cat_lover"
        />
      </div>
      <p className="mt-1 min-h-4 text-xs">
        {status.kind === "saving" ? "儲存中…" : null}
        {status.kind === "saved" ? "已儲存。舊名稱的網址會保留 30 天並自動導向新名稱。" : null}
        {status.kind === "error" ? <span className="text-red-600">{status.message}</span> : null}
        {status.kind === "idle" ? <span className="opacity-60">3–20 個英文字母、數字或底線，點選輸入框修改，離開後自動儲存。</span> : null}
      </p>
    </div>
  );
}
