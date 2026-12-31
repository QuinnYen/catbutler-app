import { Timestamp } from "firebase/firestore";
import { z } from "zod";
import { createTripDocSchema } from "@/schemas/trip-input";

/** 瀏覽器端（firebase/firestore）的文件 schema。欄位定義在 trip-input.ts，伺服器端共用同一份。 */
const timestampSchema = z.instanceof(Timestamp);

export const tripDocSchema = createTripDocSchema(timestampSchema);
export type TripDoc = z.infer<typeof tripDocSchema>;
export type Trip = TripDoc & { id: string };
