import { z } from "zod";

export const appUserSchema = z.object({
  uid: z.string().min(1),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  photoURL: z.string().nullable(),
});

export type AppUser = z.infer<typeof appUserSchema>;
