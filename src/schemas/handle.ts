import { z } from "zod";

/** 與公開網址路由衝突的名稱；須與 firestore.rules 的保留字清單一致。 */
export const RESERVED_HANDLES = [
  "app",
  "login",
  "api",
  "oauth",
  "mcp",
  "admin",
  "www",
  "u",
  "s",
  "t",
  "static",
  "_next",
] as const;

export const HANDLE_REDIRECT_DAYS = 30;

/** 3–20 個英數或底線，一律轉小寫儲存。 */
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "需為 3–20 個英文字母、數字或底線")
  .refine(
    (value) => !(RESERVED_HANDLES as readonly string[]).includes(value),
    "此名稱已保留，請換一個",
  );

export type Handle = z.infer<typeof handleSchema>;
