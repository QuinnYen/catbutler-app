"use client";

import { useState } from "react";
import { getDb } from "@/lib/firebase";
import { saveSignature } from "@/lib/user-store";
import { SIGNATURE_MAX, signatureSchema } from "@/schemas/signature";
import { Input } from "@/components/ui/input";

interface SignatureFieldProps {
  uid: string;
  signature: string;
}

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "error"; message: string };

/** 設定頁的署名：直接在輸入框改，離開輸入框或按 Enter 就自動儲存。 */
export function SignatureField({ uid, signature }: SignatureFieldProps) {
  const [value, setValue] = useState(signature);
  const [saved, setSaved] = useState(signature);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function save() {
    if (status.kind === "saving") return;
    const parsed = signatureSchema.safeParse(value);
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
      await saveSignature(getDb(), uid, parsed.data);
      setSaved(parsed.data);
      setValue(parsed.data);
      setStatus({ kind: "saved" });
    } catch {
      setStatus({ kind: "error", message: "儲存失敗，請再試一次" });
    }
  }

  return (
    <div>
      <label className="block text-sm" htmlFor="signature">
        署名
      </label>
      <Input
        id="signature"
        className="mt-1"
        value={value}
        maxLength={SIGNATURE_MAX}
        onChange={(e) => {
          setValue(e.target.value);
          setStatus({ kind: "idle" });
        }}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
        autoComplete="off"
      />
      <p className="mt-1 min-h-4 text-xs">
        {status.kind === "saving" ? "儲存中…" : null}
        {status.kind === "saved" ? "已儲存" : null}
        {status.kind === "error" ? <span className="text-red-600">{status.message}</span> : null}
        {status.kind === "idle" ? <span className="opacity-60">分享的行程頁會顯示這個名字，離開輸入框後自動儲存。</span> : null}
      </p>
    </div>
  );
}
