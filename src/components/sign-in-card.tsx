"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";

export function SignInCard() {
  const { signInWithGoogle } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    try {
      await signInWithGoogle();
      router.replace("/app");
    } catch {
      setError("登入失敗，請再試一次");
    }
  }

  return (
    <main className="safe-px safe-pt safe-pb flex min-h-dvh items-center justify-center">
      <div className="w-full max-w-sm rounded-2xl border border-foreground/10 p-6 text-center">
        <h1 className="text-2xl font-bold">CatButler 貓管家</h1>
        <p className="mt-2 text-sm opacity-70">每日行程、待辦、旅程規劃</p>
        <button
          type="button"
          onClick={handleClick}
          className="mt-6 min-h-11 w-full rounded-xl bg-brand px-4 font-medium text-white"
        >
          使用 Google 登入
        </button>
        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </div>
    </main>
  );
}
