"use client";

import { AppGate } from "@/components/app-gate";
import { HomeView } from "@/components/home-view";

export default function AppPage() {
  return <AppGate>{({ user, profile }) => <HomeView user={user} profile={profile} />}</AppGate>;
}
