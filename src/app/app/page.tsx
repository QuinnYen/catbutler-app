"use client";

import { AppGate } from "@/components/app-gate";
import { ProfileLoading } from "@/components/profile-loading";
import { HomeView } from "@/components/home-view";

export default function AppPage() {
  return <AppGate>{({ user, profile }) =>
        profile ? <HomeView user={user} profile={profile} /> : <ProfileLoading />
      }</AppGate>;
}
