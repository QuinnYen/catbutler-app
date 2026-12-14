import { z } from "zod";
import { getAdminDb } from "@/server/firestore";

const profileSchema = z.object({ displayName: z.string().nullable() });

/** users/{uid} 的顯示名稱；文件不存在或沒有名稱回傳 null。 */
export async function getDisplayName(uid: string): Promise<string | null> {
  const snap = await getAdminDb().collection("users").doc(uid).get();
  if (!snap.exists) return null;
  return profileSchema.parse(snap.data()).displayName;
}
