import { z } from "zod";
import { dueDateSchema, timeSchema } from "@/schemas/todo-input";

/** 欄位長度與筆數上限；須與 firestore.rules 一致（tests/firestore.rules.test.ts 會驗證）。 */
export const TRIP_TITLE_MAX = 100;
export const TRIP_DESTINATION_MAX = 100;
export const TRIP_SUMMARY_MAX = 500;
export const TRIP_MAX_DAYS = 60;
/** 每個使用者最多的旅程數（含垃圾桶內尚未清掉的）；擋住 AI 迴圈或誤用造成的儲存與讀取暴增。 */
export const TRIP_MAX_TRIPS = 50;
export const TRIP_MAX_ITEMS_PER_DAY = 60;
/** 整個旅程的項目總數上限；單一文件須低於 1 MiB。 */
export const TRIP_MAX_ITEMS = 300;
export const DAY_TITLE_MAX = 40;
export const DAY_NOTE_MAX = 300;
export const ITEM_TITLE_MAX = 100;
export const ITEM_PLACE_MAX = 100;
export const ITEM_ADDRESS_MAX = 200;
export const ITEM_ROUTE_MAX = 60;
export const ITEM_NOTE_MAX = 500;
export const ITEM_URL_MAX = 500;
export const ITEM_BOOKING_MAX = 100;
export const ITEM_MAX_NIGHTS = 30;
export const COST_MAX = 99_999_999;
/** 分享連結的 shareId 長度（128 位元的 base64url）。 */
export const SHARE_ID_LENGTH = 22;

/** 切回私人後，連結保留這麼多天；期間重新開啟是同一條連結，超過就由排程刪除。 */
export const SHARE_GRACE_DAYS = 7;

/** 分享連結的格式；格式不對的請求不需要碰資料庫。 */
export const shareIdSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);

export const ITEM_TYPES = ["sight", "food", "transport", "lodging", "activity", "other"] as const;
export const itemTypeSchema = z.enum(ITEM_TYPES);
export type ItemType = z.infer<typeof itemTypeSchema>;

export const ITEM_TYPE_LABELS: Readonly<Record<ItemType, string>> = {
  sight: "景點",
  food: "餐廳",
  transport: "交通",
  lodging: "住宿",
  activity: "活動",
  other: "其他",
};

export const TRIP_COLORS = ["mint", "lemon", "lilac", "salmon", "coral"] as const;
export const tripColorSchema = z.enum(TRIP_COLORS);
export type TripColor = z.infer<typeof tripColorSchema>;

export const VISIBILITIES = ["private", "unlisted", "public"] as const;
export const VISIBILITY_LABEL: Readonly<Record<(typeof VISIBILITIES)[number], string>> = {
  private: "私人",
  unlisted: "連結分享",
  public: "公開",
};
export const visibilitySchema = z.enum(VISIBILITIES);
export type Visibility = z.infer<typeof visibilitySchema>;

export const currencySchema = z.string().regex(/^[A-Z]{3}$/, "幣別需為 3 碼大寫字母，例如 TWD");

/** 只收 https 網址；空字串代表沒有。 */
const httpsUrlSchema = z
  .string()
  .max(ITEM_URL_MAX, `網址最多 ${ITEM_URL_MAX} 字`)
  .refine((value) => {
    if (value === "") return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "網址需為 https 開頭");

export const costSchema = z.object({
  amount: z.number().int("費用需為整數").min(0, "費用不可為負").max(COST_MAX, "費用過大"),
  currency: currencySchema,
});
export type Cost = z.infer<typeof costSchema>;

export const itemIdSchema = z.string().regex(/^[a-z0-9]{8}$/, "項目 id 需為 8 碼小寫英數");

/** 一個行程項目。`from`、`to` 只限交通，`nights` 只限住宿；空字串或 null 代表沒有。 */
export const tripItemSchema = z
  .object({
    id: itemIdSchema,
    type: itemTypeSchema,
    title: z.string().trim().min(1, "請輸入名稱").max(ITEM_TITLE_MAX, `名稱最多 ${ITEM_TITLE_MAX} 字`),
    startTime: timeSchema.nullable(),
    endTime: timeSchema.nullable(),
    placeName: z.string().trim().max(ITEM_PLACE_MAX, `地點名稱最多 ${ITEM_PLACE_MAX} 字`),
    address: z.string().trim().max(ITEM_ADDRESS_MAX, `地址最多 ${ITEM_ADDRESS_MAX} 字`),
    mapsUrl: httpsUrlSchema,
    from: z.string().trim().max(ITEM_ROUTE_MAX, `出發地最多 ${ITEM_ROUTE_MAX} 字`),
    to: z.string().trim().max(ITEM_ROUTE_MAX, `目的地最多 ${ITEM_ROUTE_MAX} 字`),
    nights: z.number().int("晚數需為整數").min(1, "至少 1 晚").max(ITEM_MAX_NIGHTS, `最多 ${ITEM_MAX_NIGHTS} 晚`).nullable(),
    note: z.string().trim().max(ITEM_NOTE_MAX, `備註最多 ${ITEM_NOTE_MAX} 字`),
    url: httpsUrlSchema,
    cost: costSchema.nullable(),
    bookingRef: z.string().trim().max(ITEM_BOOKING_MAX, `訂位代號最多 ${ITEM_BOOKING_MAX} 字`),
    hidden: z.boolean(),
  })
  .superRefine((item, ctx) => {
    if (item.type !== "transport" && (item.from !== "" || item.to !== "")) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "出發地與目的地只能用在交通項目" });
    }
    if (item.type !== "lodging" && item.nights !== null) {
      ctx.addIssue({ code: "custom", path: ["nights"], message: "住幾晚只能用在住宿項目" });
    }
    if (item.endTime !== null && item.startTime === null) {
      ctx.addIssue({ code: "custom", path: ["endTime"], message: "請先填開始時間" });
    }
  });
export type TripItem = z.infer<typeof tripItemSchema>;

export const tripDaySchema = z.object({
  title: z.string().trim().max(DAY_TITLE_MAX, `當天標題最多 ${DAY_TITLE_MAX} 字`),
  note: z.string().trim().max(DAY_NOTE_MAX, `當天備註最多 ${DAY_NOTE_MAX} 字`),
  items: z.array(tripItemSchema).max(TRIP_MAX_ITEMS_PER_DAY, `每天最多 ${TRIP_MAX_ITEMS_PER_DAY} 個項目`),
});
export type TripDay = z.infer<typeof tripDaySchema>;

/** 項目順序就是陣列順序；全旅程的項目 id 不可重複、總數有上限。 */
export const tripDaysSchema = z
  .array(tripDaySchema)
  .min(1, "至少要有一天")
  .max(TRIP_MAX_DAYS, `最多 ${TRIP_MAX_DAYS} 天`)
  .superRefine((days, ctx) => {
    const ids = days.flatMap((day) => day.items.map((item) => item.id));
    if (ids.length > TRIP_MAX_ITEMS) {
      ctx.addIssue({ code: "custom", message: `整個旅程最多 ${TRIP_MAX_ITEMS} 個項目` });
    }
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "項目 id 不可重複" });
    }
  });

/** 旅程本身的使用者欄位（不含天與項目）：表單用。 */
export const tripMetaSchema = z.object({
  title: z.string().trim().min(1, "請輸入旅程名稱").max(TRIP_TITLE_MAX, `名稱最多 ${TRIP_TITLE_MAX} 字`),
  destination: z.string().trim().max(TRIP_DESTINATION_MAX, `目的地最多 ${TRIP_DESTINATION_MAX} 字`),
  summary: z.string().trim().max(TRIP_SUMMARY_MAX, `簡介最多 ${TRIP_SUMMARY_MAX} 字`),
  /** 第一天的日期（目的地當地日期）；null 代表日期未定。 */
  startDate: dueDateSchema.nullable(),
  currency: currencySchema,
  color: tripColorSchema,
  showCosts: z.boolean(),
});
export type TripMeta = z.infer<typeof tripMetaSchema>;

/** 旅程的使用者欄位：表單、MCP 參數共用。 */
export const tripInputSchema = tripMetaSchema.extend({ days: tripDaysSchema });
export type TripInput = z.infer<typeof tripInputSchema>;

/**
 * `users/{uid}/trips/{tripId}` 文件的 schema。時間欄位的類別由呼叫端帶入
 * （瀏覽器端與 Admin SDK 的 Timestamp 是不同類別）。
 * `visibility`、`shareId` 只能由伺服器 API 改；purgeAt 不為 null 即在垃圾桶。
 */
export function createTripDocSchema<T extends z.ZodType>(timestamp: T) {
  return tripInputSchema.extend({
    visibility: visibilitySchema,
    shareId: z.string().length(SHARE_ID_LENGTH).nullable(),
    purgeAt: timestamp.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}
