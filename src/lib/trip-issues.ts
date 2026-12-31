import type { z } from "zod";

/** 回給 Claude 的一筆驗證問題：路徑讓它知道改哪裡，hint 告訴它怎麼改。 */
export interface TripIssue {
  path: string;
  code: string;
  message: string;
  hint?: string;
}

/** 最多回這麼多筆，附總數；避免一次塞太多讓 Claude 讀不完。 */
export const MAX_REPORTED_ISSUES = 20;

/** `["days", 1, "items", 2, "startTime"]` → `days[1].items[2].startTime`。 */
export function formatIssuePath(path: ReadonlyArray<PropertyKey>): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else out += out === "" ? String(part) : `.${String(part)}`;
  }
  return out === "" ? "trip" : out;
}

const HINTS: Readonly<Record<string, string>> = {
  startTime: '改成 24 小時制 "HH:mm"（例如 "15:00"）；原文沒寫確切時間就填 null，並把原文放進 note',
  endTime: '改成 24 小時制 "HH:mm"；沒有結束時間就填 null（有結束時間一定要有開始時間）',
  startDate: '格式 YYYY-MM-DD；原文沒寫年份就先問使用者，日期未定可填 null',
  mapsUrl: "只收 https 網址；沒有就省略或填空字串",
  url: "只收 https 網址；沒有就省略或填空字串",
  cost: '費用是非負整數加 3 碼大寫幣別，例如 {"amount": 3200, "currency": "JPY"}；不確定就省略',
  currency: '3 碼大寫字母，例如 "TWD"、"JPY"',
  from: "出發地只有 type 為 transport 的項目可填；其他類型請省略",
  to: "目的地只有 type 為 transport 的項目可填；其他類型請省略",
  nights: "住幾晚只有 type 為 lodging 的項目可填（1 到 30）；其他類型請省略",
  id: "項目 id 由伺服器產生，新增時不要傳",
};

export function issuesFromZod(error: z.ZodError, prefix: string = ""): TripIssue[] {
  return error.issues.map((issue) => {
    const path = formatIssuePath(issue.path);
    const key = [...issue.path].reverse().find((part): part is string => typeof part === "string");
    const hint = key === undefined ? undefined : HINTS[key];
    return {
      path: prefix === "" ? path : path === "trip" ? prefix : `${prefix}.${path}`,
      code: issue.code,
      message: issue.message,
      ...(hint === undefined ? {} : { hint }),
    };
  });
}

/** 成功時附帶、不擋寫入的提醒。 */
export interface TripWarning {
  path: string;
  code: string;
  message: string;
}

export function issuesPayload(issues: readonly TripIssue[]): { ok: false; errorCount: number; errors: TripIssue[] } {
  return { ok: false, errorCount: issues.length, errors: issues.slice(0, MAX_REPORTED_ISSUES) };
}
