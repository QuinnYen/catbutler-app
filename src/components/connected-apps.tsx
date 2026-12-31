"use client";

import { useEffect, useState } from "react";
import { grantsResponseSchema, type GrantItem } from "@/schemas/grants";
import { Button } from "@/components/ui/button";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const SCOPE_LABELS = { read: "讀取", write: "寫入" } as const;

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

async function fetchGrants(): Promise<GrantItem[]> {
  const response = await fetch("/api/grants", { cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  return grantsResponseSchema.parse(await response.json()).grants;
}

/** 設定頁的「已授權的應用程式」：列出透過 MCP 連線的 Claude 等應用，可撤銷。 */
export function ConnectedApps() {
  const [grants, setGrants] = useState<GrantItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchGrants().then(
      (items) => {
        if (active) setGrants(items);
      },
      () => {
        if (active) setError("無法載入，請稍後再試。");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function revoke(id: string) {
    setConfirming(null);
    try {
      const response = await fetch("/api/grants", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok && response.status !== 404) throw new Error(String(response.status));
      setGrants(await fetchGrants());
      setError(null);
    } catch {
      setError("撤銷失敗，請稍後再試。");
    }
  }

  return (
    <section className={cn(cardClassName, "mt-5 p-4")}>
      <h2 className="font-black">已授權的應用程式</h2>
      <p className="mt-1 text-xs opacity-70">這些應用程式可以透過 MCP 讀取或修改你的待辦。撤銷後立即失效，要再用需重新授權。</p>
      {error !== null ? <p className="mt-2 text-sm">{error}</p> : null}
      {grants === null && error === null ? <p className="mt-2 text-sm">載入中…</p> : null}
      {grants?.length === 0 ? <p className="mt-2 text-sm">目前沒有已授權的應用程式。</p> : null}
      <ul className="mt-2 space-y-3">
        {grants?.map((grant) => (
          <li key={grant.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p className="font-bold">{grant.clientHost}</p>
              <p className="text-xs opacity-70">
                權限：{grant.scopes.map((scope) => SCOPE_LABELS[scope]).join("、")}
              </p>
              <p className="text-xs opacity-70">授權於 {formatTime(grant.createdAt)}，最後使用 {formatTime(grant.lastUsedAt)}</p>
            </div>
            <Button type="button"
              className="shrink-0"
              onClick={confirming === grant.id ? () => void revoke(grant.id) : () => setConfirming(grant.id)}
>
              {confirming === grant.id ? "確定撤銷？" : "撤銷"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
