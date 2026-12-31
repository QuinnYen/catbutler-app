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
  /** 署名（欄位沿用舊名 handle）。 */
  handle: z.string().nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

export type UserDoc = z.infer<typeof userDocSchema>;
