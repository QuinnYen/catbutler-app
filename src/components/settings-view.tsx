"use client";

import Link from "next/link";
import { ConnectedApps } from "@/components/connected-apps";
import { SignatureField } from "@/components/signature-field";
import type { AppUser, UserDoc } from "@/schemas/user";
import { buttonVariants } from "@/components/ui/button";
import { cardClassName } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface SettingsViewProps {
  user: AppUser;
  profile: UserDoc;
}

export function SettingsView({ user, profile }: SettingsViewProps) {
  return (
    <div className="safe-px safe-pt safe-pb min-h-dvh bg-home">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-center gap-3">
          <Link href="/app" className={cn(buttonVariants(), "flex items-center rounded-full shadow-[3px_3px_0_var(--foreground)]")}>
            ‹ 首頁
          </Link>
          <h1 className="flex-1 text-2xl font-black text-white">設定</h1>
        </header>

        <section className={cn(cardClassName, "mt-5 p-4")}>
          <h2 className="font-black">帳號</h2>
          <p className="mt-2 text-sm">已用 Google 登入：{user.email ?? user.displayName}</p>
          <div className="mt-3">
            <SignatureField uid={user.uid} signature={profile.handle ?? ""} />
          </div>
        </section>

        <ConnectedApps />
      </div>
    </div>
  );
}
