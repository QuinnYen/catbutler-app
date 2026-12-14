import { redirect } from "next/navigation";
import { SignInCard } from "@/components/sign-in-card";
import { getSessionUser } from "@/lib/session";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/app");
  return <SignInCard />;
}
