import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { TripView } from "@/components/trip-view";
import { appOrigin } from "@/lib/origin";
import { jsonLdString, seoDescription, seoRobots, seoTitle, tripJsonLd } from "@/lib/trip-seo";
import { readSharedTrip } from "@/server/shares";

/** 公開頁快取 60 秒：同一條連結不論多少人看，一分鐘內最多讀一次資料庫。內容不含任何登入資訊。 */
export const revalidate = 60;

/** 建置時不預先產生任何頁面；第一次請求產生後依 revalidate 快取（ISR）。 */
export function generateStaticParams(): Array<{ shareId: string }> {
  return [];
}

interface PageProps {
  params: Promise<{ shareId: string }>;
}

// 同一次請求內 metadata 與頁面共用一次讀取。
const load = cache(readSharedTrip);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const shared = await load((await params).shareId);
  if (shared === null) return {};
  const { shareId } = await params;
  const url = `${appOrigin()}/t/${shareId}`;
  const title = seoTitle(shared.trip);
  const description = seoDescription(shared.trip);
  return {
    metadataBase: new URL(appOrigin()),
    title,
    description,
    robots: seoRobots(shared.visibility),
    alternates: { canonical: url },
    openGraph: { type: "article", title, description, url, siteName: "CatButler 貓管家", locale: "zh_TW" },
    twitter: { card: "summary", title, description },
  };
}

/** 虛空頁（連結不存在、已關閉、旅程在垃圾桶或已刪除）由同層的 not-found.tsx 顯示。 */
export default async function SharedTripPage({ params }: PageProps) {
  const { shareId } = await params;
  const shared = await load(shareId);
  if (shared === null) notFound();
  return (
    <main className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-2xl">
      <TripView trip={shared.trip} copyHref={`/app/trips/copy?from=${shareId}`} />
      {shared.visibility === "public" ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(tripJsonLd(shared.trip, `${appOrigin()}/t/${shareId}`)) }} />
      ) : null}
      <p className="mt-8 text-center text-xs font-bold opacity-70">CatButler 貓管家</p>
    </main>
  );
}
