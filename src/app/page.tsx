"use client";

import { useAuth } from "@/components/auth-provider";
import { HandleSetup } from "@/components/handle-setup";
import { HomeView } from "@/components/home-view";
import { SignInCard } from "@/components/sign-in-card";

export default function Page() {
  const { status, user, profile } = useAuth();

  if (status === "signedOut") return <SignInCard />;
  if (status === "loading" || !user || !profile) {
    return <main className="flex min-h-dvh items-center justify-center">載入中…</main>;
  }
  return profile.handle === null ? <HandleSetup uid={user.uid} /> : <HomeView />;
}
