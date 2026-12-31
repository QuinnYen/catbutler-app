"use client";

import { Suspense } from "react";
import { AppGate } from "@/components/app-gate";
import { TripCopyCard } from "@/components/trip-copy-card";

export default function TripCopyPage() {
  return (
    <AppGate>
      {() => (
        <Suspense fallback={null}>
          <TripCopyCard />
        </Suspense>
      )}
    </AppGate>
  );
}
