import type { ReactNode } from "react";
import { AuthProvider } from "@/components/auth-provider";
import { UpdateToast } from "@/components/update-toast";

interface AppLayoutProps {
  children: ReactNode;
}

/** /app/* 的登入守門在 src/proxy.ts；這裡不讀 cookie，頁面才能維持靜態、可被預取。 */
export default function AppLayout({ children }: AppLayoutProps) {
  return (
    <AuthProvider>
      {children}
      <UpdateToast />
    </AuthProvider>
  );
}
