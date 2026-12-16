"use client";

import { AppGate } from "@/components/app-gate";
import { DailyBoard } from "@/components/daily-board";

export default function DailiesPage() {
  return <AppGate>{({ user }) => <DailyBoard uid={user.uid} />}</AppGate>;
}
