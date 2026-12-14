"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth-provider";
import { HandleSetup } from "@/components/handle-setup";
import { HomeView } from "@/components/home-view";

export default function AppPage() {
  const { status, user, profile } = useAuth();
  const router = useRouter();

  // 伺服器認得登入者、但客戶端的 Firebase 登入已失效：清掉 session 回登入頁。
  useEffect(() => {
    if (status !== "signedOut") return;
    fetch("/api/session", { method: "DELETE" }).finally(() => router.replace("/login"));
  }, [status, router]);

  if (status !== "signedIn" || !user || !profile) {
    return <main className="flex min-h-dvh items-center justify-center">載入中…</main>;
  }
  return profile.handle === null ? <HandleSetup uid={user.uid} /> : <HomeView />;
}
