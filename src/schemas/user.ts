import { Timestamp } from "firebase/firestore";
import { z } from "zod";

/** 登入狀態用的使用者（來自 Firebase Auth）。 */
export const appUserSchema = z.object({
  uid: z.string().min(1),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  photoURL: z.string().nullable(),
});

export type AppUser = z.infer<typeof appUserSchema>;

const timestampSchema = z.instanceof(Timestamp);

/** `users/{uid}` 文件。欄位長度上限須與 firestore.rules 一致。 */
export const userDocSchema = z.object({
  displayName: z.string().max(200).nullable(),
  email: z.string().max(320).nullable(),
  photoURL: z.string().max(2048).nullable(),
  handle: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type UserDoc = z.infer<typeof userDocSchema>;

/**
 * `handles/{handle}` 文件。
 * 使用中：redirectTo、expiresAt 皆為 null。
 * 已更換：redirectTo 為新 handle，expiresAt 為 30 天後，期間舊網址 301 導向新 handle。
 */
export const handleDocSchema = z.object({
  uid: z.string().min(1),
  redirectTo: z.string().nullable(),
  expiresAt: timestampSchema.nullable(),
  updatedAt: timestampSchema,
});

export type HandleDoc = z.infer<typeof handleDocSchema>;
