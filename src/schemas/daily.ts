import { Timestamp } from "firebase/firestore";
import { z } from "zod";
import { createDailyDocSchema, createDailyLogDocSchema } from "@/schemas/daily-input";

/** 瀏覽器端（firebase/firestore）的文件 schema。欄位定義在 daily-input.ts，伺服器端共用同一份。 */
const timestampSchema = z.instanceof(Timestamp);

export const dailyDocSchema = createDailyDocSchema(timestampSchema);
export type DailyDoc = z.infer<typeof dailyDocSchema>;
export type Daily = DailyDoc & { id: string };

export const dailyLogDocSchema = createDailyLogDocSchema(timestampSchema);
export type DailyLogDoc = z.infer<typeof dailyLogDocSchema>;
