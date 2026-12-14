import { z } from "zod";
import { scopeSchema } from "@/schemas/oauth";

/** GET /api/grants 的回應（設定頁用）。 */
export const grantsResponseSchema = z.object({
  grants: z.array(
    z.object({
      id: z.string(),
      clientHost: z.string(),
      scopes: z.array(scopeSchema),
      createdAt: z.string(),
      lastUsedAt: z.string(),
    }),
  ),
});
export type GrantsResponse = z.infer<typeof grantsResponseSchema>;
export type GrantItem = GrantsResponse["grants"][number];
