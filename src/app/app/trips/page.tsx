"use client";

import { Suspense } from "react";
import { AppGate } from "@/components/app-gate";
import { TripBoard } from "@/components/trip-board";

export default function TripsPage() {
  return (
    <AppGate>
      {({ user, profile }) => (
        <Suspense fallback={null}>
          <TripBoard uid={user.uid} handle={profile?.handle ?? ""} />
        </Suspense>
      )}
    </AppGate>
  );
}
