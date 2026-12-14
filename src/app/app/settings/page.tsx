"use client";

import { AppGate } from "@/components/app-gate";
import { ProfileLoading } from "@/components/profile-loading";
import { SettingsView } from "@/components/settings-view";

export default function SettingsPage() {
  return <AppGate>{({ user, profile }) =>
        profile ? <SettingsView user={user} profile={profile} /> : <ProfileLoading />
      }</AppGate>;
}
