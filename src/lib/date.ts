const taipeiDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Asia/Taipei 的今天，格式 YYYY-MM-DD。 */
export function todayTaipei(now: Date = new Date()): string {
  return taipeiDateFormat.format(now);
}
