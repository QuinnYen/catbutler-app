import type { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { appOrigin } from "@/lib/origin";
import { listPublicShares } from "@/server/shares";

// 執行時才產生（建置時沒有資料庫與網址設定）；結果快取一天，抓取再頻繁也一天最多讀一次。
export const dynamic = "force-dynamic";

const cachedShares = unstable_cache(listPublicShares, ["public-shares"], { revalidate: 86400 });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const shares = await cachedShares();
  return shares.map(({ shareId, updatedAtMs }) => ({ url: `${appOrigin()}/t/${shareId}`, lastModified: new Date(updatedAtMs) }));
}
