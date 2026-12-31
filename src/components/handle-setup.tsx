"use client";

import { HandleForm } from "@/components/handle-form";
import { Card } from "@/components/ui/card";

interface HandleSetupProps {
  uid: string;
}

export function HandleSetup({ uid }: HandleSetupProps) {
  return (
    <main className="safe-px safe-pt safe-pb flex min-h-dvh items-center justify-center bg-home">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-xl font-bold">設定你的帳號名稱</h1>
        <p className="mb-5 mt-2 text-sm opacity-70">之後分享的行程頁網址會用這個名稱，可以再更改。</p>
        <HandleForm uid={uid} currentHandle={null} submitLabel="開始使用" />
      </Card>
    </main>
  );
}
