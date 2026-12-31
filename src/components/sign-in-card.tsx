"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { safeNext } from "@/lib/safe-next";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function SignInCard() {
  const { signInWithGoogle } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    try {
      await signInWithGoogle();
      // OAuth 授權流程帶來的 next 是路由處理器，要整頁導向，不能走客戶端路由。
      const next = safeNext(new URLSearchParams(window.location.search).get("next"));
      if (next !== null) {
        window.location.assign(next);
        return;
      }
      router.replace("/app");
    } catch {
      setError("登入失敗，請再試一次");
    }
  }

  return (
    <main className="safe-px safe-pt safe-pb flex min-h-dvh items-center justify-center bg-home">
      <Card className="w-full max-w-sm p-6 text-center">
        <h1 className="text-2xl font-bold">CatButler 貓管家</h1>
        <p className="mt-2 text-sm opacity-70">每日行程、待辦、旅程規劃</p>
        <Button variant="brand"
          type="button"
          onClick={handleClick}
          className="mt-6 w-full"
>
          使用 Google 登入
        </Button>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </Card>
    </main>
  );
}
