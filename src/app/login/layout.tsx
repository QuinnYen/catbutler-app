import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth-provider";

/** 登入相關的程式只在需要的路由載入；公開的分享頁不會載入 Firebase 登入的 JavaScript。 */
export default function LoginLayout({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
