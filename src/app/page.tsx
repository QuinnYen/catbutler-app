"use client";

import { useAuth } from "@/components/auth-provider";
import { HomeView } from "@/components/home-view";
import { SignInCard } from "@/components/sign-in-card";

export default function Page() {
  const { status } = useAuth();

  if (status === "loading") {
    return <main className="flex min-h-dvh items-center justify-center">載入中…</main>;
  }
  return status === "signedIn" ? <HomeView /> : <SignInCard />;
}
