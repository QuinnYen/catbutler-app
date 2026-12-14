import { z } from "zod";

/** POST /api/session 的請求內容：登入後由客戶端取得的 Firebase ID token。 */
export const createSessionBodySchema = z.object({
  idToken: z.string().min(1),
});

export type CreateSessionBody = z.infer<typeof createSessionBodySchema>;
