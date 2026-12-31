import { itemCount } from "@/lib/trip-edit";
import type { TripDetail, TripSummary } from "@/schemas/mcp-trip";
import { shareUrl } from "@/server/shares";
import { inTrashNow, tripAppUrl, type ServerTrip } from "@/server/trips";

const iso = (ms: number) => new Date(ms).toISOString();

export function toTripSummary(trip: ServerTrip, nowMs: number): TripSummary {
  const inTrash = inTrashNow(trip, nowMs);
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    currency: trip.currency,
    color: trip.color,
    dayCount: trip.days.length,
    itemCount: itemCount(trip.days),
    visibility: trip.visibility,
    showCosts: trip.showCosts,
    inTrash,
    trashExpiresAt: inTrash && trip.purgeAt !== null ? iso(trip.purgeAt.toMillis()) : null,
    createdAt: iso(trip.createdAt.toMillis()),
    updatedAt: iso(trip.updatedAt.toMillis()),
  };
}

export function toTripDetail(trip: ServerTrip, nowMs: number): TripDetail {
  const shareLink = trip.visibility !== "private" && trip.shareId !== null ? shareUrl(trip.shareId) : null;
  return { ...toTripSummary(trip, nowMs), summary: trip.summary, days: trip.days, appUrl: tripAppUrl(trip.id), shareUrl: shareLink };
}
