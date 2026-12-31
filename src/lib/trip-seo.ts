import type { PublicTrip } from "@/lib/trip-public";
import type { Visibility } from "@/schemas/trip-input";

/** 分享頁的搜尋與社群預覽資料；純函式，與頁面分開才好測試。 */

export function seoTitle(trip: PublicTrip): string {
  return trip.destination !== "" && !trip.title.includes(trip.destination) ? `${trip.title}（${trip.destination}）` : trip.title;
}

const DESCRIPTION_MAX = 160;

export function seoDescription(trip: PublicTrip): string {
  const text = trip.summary !== "" ? trip.summary.replace(/\s+/g, " ") : `${trip.days.length} 天 ${trip.days.reduce((n, day) => n + day.items.length, 0)} 個行程的旅程規劃`;
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1)}…` : text;
}

/** unlisted 不讓搜尋引擎收錄；只有 public 可以。 */
export function seoRobots(visibility: Exclude<Visibility, "private">): { index: boolean; follow: boolean } {
  return visibility === "public" ? { index: true, follow: true } : { index: false, follow: false };
}

/** schema.org TouristTrip：只放標題等公開的文字，不放費用、網址、地址。 */
export function tripJsonLd(trip: PublicTrip, url: string): Record<string, unknown> {
  const names = trip.days.flatMap((day) => day.items.map((item) => item.title));
  return {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name: trip.title,
    description: seoDescription(trip),
    url,
    itinerary: {
      "@type": "ItemList",
      numberOfItems: names.length,
      itemListElement: names.map((name, i) => ({ "@type": "ListItem", position: i + 1, name })),
    },
  };
}

/** 放進 <script> 的 JSON：把 < 跳脫，避免內容含 </script> 時跳出標籤。 */
export function jsonLdString(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** 預覽圖用色（與 globals.css 的色塊一致）。 */
export const OG_COLORS: Readonly<Record<PublicTrip["color"], string>> = {
  mint: "#8ee6c1",
  lemon: "#ffe45c",
  lilac: "#b9a6ff",
  salmon: "#ff9d8f",
  coral: "#ff7a66",
};

const OG_TITLE_MAX = 36;

export interface OgText {
  title: string;
  meta: string;
  owner: string;
}

/** 預覽圖上的文字：只用公開輸出的標題、目的地、天數；過長的標題截斷。 */
export function ogText(trip: PublicTrip): OgText {
  const title = trip.title.length > OG_TITLE_MAX ? `${trip.title.slice(0, OG_TITLE_MAX - 1)}…` : trip.title;
  return {
    title,
    meta: [trip.destination, `${trip.days.length} 天`].filter((part) => part !== "").join(" · "),
    owner: trip.ownerHandle !== "" ? `由 @${trip.ownerHandle} 規劃` : "",
  };
}
