"use client";

import { AppGate } from "@/components/app-gate";
import { SettingsView } from "@/components/settings-view";

export default function SettingsPage() {
  return <AppGate>{({ user, profile }) => <SettingsView user={user} profile={profile} />}</AppGate>;
}
