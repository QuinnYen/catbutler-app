import { z } from "zod";
import { visibilitySchema, type Visibility } from "@/schemas/trip-input";

export interface SharingChange {
  visibility?: Visibility;
  showCosts?: boolean;
  regenerate?: boolean;
}

const responseSchema = z.object({
  visibility: visibilitySchema,
  showCosts: z.boolean(),
  shareUrl: z.string().nullable(),
  keptUntil: z.string().nullable(),
});
export type SharingResult = z.infer<typeof responseSchema>;

/** 呼叫分享 API（伺服器同時更新旅程與連結）。失敗丟出帶有可顯示訊息的 Error。 */
export async function updateSharing(tripId: string, change: SharingChange): Promise<SharingResult> {
  const response = await fetch(`/api/trips/${encodeURIComponent(tripId)}/share`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  });
  if (!response.ok) {
    const body = z.object({ message: z.string().optional() }).safeParse(await response.json().catch(() => null));
    throw new Error(body.success && body.data.message ? body.data.message : "設定失敗，請再試一次");
  }
  return responseSchema.parse(await response.json());
}
