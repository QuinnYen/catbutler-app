import { redirect } from "next/navigation";

/** 首頁不放內容：一律進 /app，未登入再由 /app 的守門導向 /login。 */
export default function Page(): never {
  redirect("/app");
}
