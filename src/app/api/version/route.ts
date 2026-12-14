import { BUILD_ID } from "@/lib/build-id";

/** 目前正在跑的版本號；前端用它判斷是否有新版本。不需登入，不快取。 */
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ version: BUILD_ID }, { headers: { "Cache-Control": "no-store" } });
}
