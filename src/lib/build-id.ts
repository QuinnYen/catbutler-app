import { z } from "zod";

/** 這次建置的版本號：next.config.ts 在建置時產生，前端與 /api/version 讀到的是同一個值。 */
export const BUILD_ID = z.string().min(1).parse(process.env.NEXT_PUBLIC_BUILD_ID);
