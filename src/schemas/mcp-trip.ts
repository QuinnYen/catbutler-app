import { z } from "zod";
import { idSchema } from "@/schemas/mcp";
import { dueDateSchema } from "@/schemas/todo-input";
import { itemIdSchema, itemTypeSchema, tripColorSchema, tripDaySchema, visibilitySchema, TRIP_MAX_TRIPS } from "@/schemas/trip-input";

/**
 * 旅程 tools 的輸入只約束「型別與列舉」，長度、格式、跨欄位規則一律由伺服器用
 * trip-input.ts 的 schema 驗證，這樣錯誤才能整批回報並附上欄位路徑與修正提示（見 lib/trip-issues.ts）。
 */

export const MAX_TRIP_OPS = 50;
export const TRIP_LIST_DEFAULT = 20;
export const TRIP_LIST_MAX = 50;

// ── 輸出 ──

export const tripSummarySchema = z.object({
  id: idSchema,
  title: z.string(),
  destination: z.string(),
  startDate: dueDateSchema.nullable(),
  currency: z.string(),
  color: tripColorSchema,
  dayCount: z.number().int(),
  itemCount: z.number().int(),
  visibility: visibilitySchema,
  showCosts: z.boolean(),
  inTrash: z.boolean(),
  /** 在垃圾桶時，到期自動永久刪除的時間。 */
  trashExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  /** edit_trip 的 baseUpdatedAt 要帶這個值。 */
  updatedAt: z.string(),
});
export type TripSummary = z.infer<typeof tripSummarySchema>;

/** get_trip：完整內容。項目的 id 用來指定 edit_trip 的操作；bookingRef 與 hidden 只有本人看得到。 */
export const tripDetailSchema = tripSummarySchema.extend({
  summary: z.string(),
  days: z.array(tripDaySchema),
  appUrl: z.string(),
  /** 分享連結；私人（含連結已關閉）時為 null。 */
  shareUrl: z.string().nullable(),
});
export type TripDetail = z.infer<typeof tripDetailSchema>;

export const tripWarningSchema = z.object({ path: z.string(), code: z.string(), message: z.string() });

export const listTripsOutputSchema = z.object({
  trips: z.array(tripSummarySchema),
  /** 符合條件的總筆數；大於 trips 的長度代表結果被截斷。 */
  total: z.number().int(),
});

export const getTripOutputSchema = z.object({ trip: tripDetailSchema });

export const tripWriteOutputSchema = z.object({
  ok: z.literal(true),
  tripId: idSchema,
  appUrl: z.string(),
  dayCount: z.number().int(),
  itemCount: z.number().int(),
  /** 下一次 edit_trip 的 baseUpdatedAt。 */
  updatedAt: z.string(),
  warnings: z.array(tripWarningSchema),
});

export const sharingOutputSchema = z.object({
  ok: z.literal(true),
  visibility: visibilitySchema,
  showCosts: z.boolean(),
  /** 連結目前可用時的網址；私人時為 null。 */
  shareUrl: z.string().nullable(),
  /** 連結關閉後保留到何時（期間重新開啟是同一條連結）；沒有則為 null。 */
  keptUntil: z.string().nullable(),
});

export const tripStateOutputSchema = z.object({ trip: tripSummarySchema });

// ── 輸入 ──

const itemFields = {
  title: z.string().describe("項目名稱，最多 100 字"),
  startTime: z.string().nullable().describe('開始時間，24 小時制 "HH:mm"；不確定就省略或 null'),
  endTime: z.string().nullable().describe('結束時間 "HH:mm"；有結束時間一定要有開始時間'),
  placeName: z.string().describe("地點名稱，最多 100 字"),
  address: z.string().describe("地址，最多 200 字；住宿的地址不會公開"),
  mapsUrl: z.string().describe("地圖連結，只收 https"),
  from: z.string().describe("出發地，只有 type 為 transport 可填"),
  to: z.string().describe("目的地，只有 type 為 transport 可填"),
  nights: z.number().nullable().describe("住幾晚（1 到 30），只有 type 為 lodging 可填"),
  note: z.string().describe("備註，最多 500 字；原文模糊或有疑問的地方寫在這裡"),
  url: z.string().describe("官網或票券連結，只收 https"),
  cost: z
    .object({ amount: z.number(), currency: z.string() })
    .nullable()
    .describe('費用：非負整數加 3 碼大寫幣別，例如 {"amount": 3200, "currency": "JPY"}；不確定就省略'),
  bookingRef: z.string().describe("訂位、訂房、訂票代號；永遠不會公開"),
  hidden: z.boolean().describe("true 代表這個項目不出現在分享頁"),
};

/** 新增項目：type 與 title 必填，其他都可省略。 */
export const newItemInputSchema = z.object(itemFields).partial().extend({ type: itemTypeSchema, title: itemFields.title });
export type NewItemInput = z.infer<typeof newItemInputSchema>;

/** 修改項目：只傳要改的欄位；null 或空字串代表清除。 */
export const itemPatchSchema = z.object(itemFields).partial().extend({ type: itemTypeSchema.optional() });

const dayInputSchema = z.object({
  title: z.string().optional().describe("當天標題，最多 40 字"),
  note: z.string().optional().describe("當天備註，最多 300 字"),
  items: z.array(newItemInputSchema).optional().describe("當天的項目，依發生順序排列"),
});

export const listTripsInputSchema = z.object({
  query: z.string().trim().max(100).optional().describe("比對標題與目的地"),
  includeTrash: z.boolean().default(false),
  limit: z.number().int().min(1).max(TRIP_LIST_MAX).default(TRIP_LIST_DEFAULT),
});

export const getTripInputSchema = z.object({ id: idSchema });

export const createTripInputSchema = z.object({
  title: z.string().describe("旅程名稱，最多 100 字"),
  destination: z.string().optional().describe("目的地，例如「京都、大阪」"),
  summary: z.string().optional().describe("簡介，最多 500 字"),
  startDate: z.string().nullable().optional().describe("第一天的日期 YYYY-MM-DD；沒有年份資訊就先問使用者，或省略（日期未定）"),
  currency: z.string().optional().describe('預設幣別，3 碼大寫，預設 "TWD"'),
  color: tripColorSchema.optional(),
  days: z.array(dayInputSchema).describe("每個元素是一天（第 1 天在最前面），至少 1 天、最多 60 天；整個旅程最多 300 個項目"),
});
export type CreateTripArgs = z.infer<typeof createTripInputSchema>;

/** edit_trip 的單一操作。day 與 position 都以 1 起算。 */
export const tripOpSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_trip"),
    title: z.string().optional(),
    destination: z.string().optional(),
    summary: z.string().optional(),
    startDate: z.string().nullable().optional(),
    currency: z.string().optional(),
    color: tripColorSchema.optional(),
  }),
  z.object({
    op: z.literal("add_day"),
    day: z.number().int().optional().describe("插入的位置（1 起算），省略代表加在最後"),
    title: z.string().optional(),
    note: z.string().optional(),
  }),
  z.object({
    op: z.literal("remove_day"),
    day: z.number().int(),
    confirmRemoveItems: z.boolean().optional().describe("那一天有項目時必須設為 true，否則整批失敗"),
  }),
  z.object({ op: z.literal("set_day"), day: z.number().int(), title: z.string().optional(), note: z.string().optional() }),
  z.object({
    op: z.literal("add_item"),
    day: z.number().int(),
    item: newItemInputSchema,
    position: z.number().int().optional().describe("該天的第幾個（1 起算），省略代表加在最後"),
  }),
  itemPatchSchema.extend({ op: z.literal("update_item"), itemId: itemIdSchema }),
  z.object({
    op: z.literal("move_item"),
    itemId: itemIdSchema,
    day: z.number().int(),
    position: z.number().int().optional().describe("移動後在該天的第幾個（1 起算），省略代表放最後"),
  }),
  z.object({ op: z.literal("remove_item"), itemId: itemIdSchema }),
  z.object({ op: z.literal("sort_day"), day: z.number().int().describe("把這一天有時間的項目依開始時間排序") }),
]);
export type TripOp = z.infer<typeof tripOpSchema>;

export const editTripInputSchema = z.object({
  id: idSchema,
  baseUpdatedAt: z.string().describe("get_trip 回傳的 updatedAt；旅程在那之後被改過就會失敗，要重新 get_trip"),
  ops: z.array(tripOpSchema).min(1).max(MAX_TRIP_OPS),
});
export type EditTripArgs = z.infer<typeof editTripInputSchema>;

/** AI 只能設私人或連結分享；公開要使用者在 App 內自己按。 */
export const setTripSharingInputSchema = z.object({
  id: idSchema,
  visibility: z.enum(["private", "unlisted"]).optional().describe("private 私人（關閉連結，保留 7 天）；unlisted 連結分享（知道連結的人可看，搜尋引擎不收錄）。不傳代表不改"),
  showCosts: z.boolean().optional().describe("分享頁是否顯示費用；預設不顯示。只在使用者明確要求時才開"),
  regenerate: z.boolean().optional().describe("true 會讓舊連結立刻失效並換新連結；只在使用者明確要求時才用"),
});

export const trashTripInputSchema = z.object({ id: idSchema });
export const restoreTripInputSchema = z.object({ id: idSchema });

export { TRIP_MAX_TRIPS };
