"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { shareIdSchema } from "@/schemas/trip-input";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const responseSchema = z.object({ tripId: z.string(), message: z.string().optional() });

/** 「複製到我的旅程」的確認卡片：連結來自分享頁，登入守門由 /app 的 proxy 與 AppGate 負責。 */
export function TripCopyCard() {
  const router = useRouter();
  const from = shareIdSchema.safeParse(useSearchParams().get("from"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy(shareId: string) {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/trips/copy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareId }),
    }).catch(() => null);
    const body = response === null ? null : await response.json().catch(() => null);
    const parsed = z.object({ tripId: z.string() }).safeParse(body);
    if (response?.ok && parsed.success) {
      router.replace(`/app/trips?id=${parsed.data.tripId}`);
      return;
    }
    const message = responseSchema.partial().safeParse(body);
    setError(message.success && message.data.message ? message.data.message : "複製失敗，請再試一次");
    setBusy(false);
  }

  return (
    <div className="safe-px safe-pt safe-pb mx-auto flex min-h-dvh max-w-md items-center">
      <Card className="w-full !rounded-3xl bg-white p-5 !shadow-[5px_5px_0_var(--foreground)]">
        <h1 className="text-xl font-black">複製到我的旅程</h1>
        {from.success ? (
          <>
            <p className="mt-2 text-sm">會把這個旅程複製成你自己的私人旅程，之後可以自由修改。隱藏的項目、訂位代號與住宿地址不會帶過來。</p>
            {error ? <p className="mt-2 text-sm font-bold text-red-700">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <Link href={`/t/${from.data}`} className={buttonVariants()}>
                回去看看
              </Link>
              <Button variant="brand" type="button" disabled={busy} onClick={() => void copy(from.data)}>
                {busy ? "複製中…" : "複製"}
              </Button>
            </div>
          </>
        ) : (
          <p className="mt-2 text-sm">連結不正確，請從分享頁的「複製到我的旅程」進入。</p>
        )}
      </Card>
    </div>
  );
}
