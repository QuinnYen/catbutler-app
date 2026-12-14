"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/components/auth-provider";
import { HandleSetup } from "@/components/handle-setup";
import type { AppUser, UserDoc } from "@/schemas/user";

interface AppGateProps {
  children: (session: { user: AppUser; profile: UserDoc | null }) => ReactNode;
}

/**
 * /app/* 各頁共用：等登入、失效時回登入頁。使用者文件不擋畫面：
 * 載入前 profile 為 null，載入後若還沒設帳號名稱就改顯示設定畫面。
 */
export function AppGate({ children }: AppGateProps) {
  const { status, user, profile } = useAuth();
  const router = useRouter();

  // 伺服器認得登入者、但客戶端的 Firebase 登入已失效：清掉 session 回登入頁。
  useEffect(() => {
    if (status !== "signedOut") return;
    fetch("/api/session", { method: "DELETE" }).finally(() => router.replace("/login"));
  }, [status, router]);

  if (status !== "signedIn" || !user) {
    return <main className="flex min-h-dvh items-center justify-center">載入中…</main>;
  }
  if (profile && profile.handle === null) return <HandleSetup uid={user.uid} />;
  return children({ user, profile });
}
