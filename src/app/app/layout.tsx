import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionUser } from "@/lib/session";

interface AppLayoutProps {
  children: ReactNode;
}

/** /app/* 的守門：沒有有效 session cookie 就導回 /login。 */
export default async function AppLayout({ children }: AppLayoutProps) {
  if (!(await getSessionUser())) redirect("/login");
  return children;
}
