"use client";

import { useState } from "react";
import { HandleForm } from "@/components/handle-form";
import { TodoBoard } from "@/components/todo-board";
import { useAuth } from "@/components/auth-provider";

interface HomeCardProps {
  title: string;
  description: string;
}

function HomeCard({ title, description }: HomeCardProps) {
  return (
    <section className="rounded-2xl border border-foreground/10 p-4">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm opacity-70">{description}</p>
    </section>
  );
}

export function HomeView() {
  const { user, profile, signOut } = useAuth();
  const [editingHandle, setEditingHandle] = useState(false);

  return (
    <div className="safe-px safe-pt safe-pb mx-auto min-h-dvh max-w-4xl">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">CatButler 貓管家</h1>
        <button
          type="button"
          onClick={signOut}
          className="min-h-11 rounded-xl border border-foreground/20 px-3 text-sm"
        >
          登出
        </button>
      </header>
      <p className="mt-4">哈囉，{user?.displayName ?? user?.email}</p>
      <section className="mt-4 rounded-2xl border border-foreground/10 p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">
            帳號名稱：<span className="font-semibold">@{profile?.handle}</span>
          </p>
          <button
            type="button"
            onClick={() => setEditingHandle((v) => !v)}
            className="min-h-11 rounded-xl border border-foreground/20 px-3 text-sm"
          >
            {editingHandle ? "取消" : "更改"}
          </button>
        </div>
        {editingHandle && user ? (
          <div className="mt-3">
            <HandleForm
              uid={user.uid}
              currentHandle={profile?.handle ?? null}
              submitLabel="儲存"
              onDone={() => setEditingHandle(false)}
            />
            <p className="mt-2 text-xs opacity-60">舊名稱的網址會保留 30 天並自動導向新名稱。</p>
          </div>
        ) : null}
      </section>
      {user ? <TodoBoard uid={user.uid} /> : null}
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <HomeCard title="每日項目" description="即將推出" />
        <HomeCard title="旅程規劃" description="即將推出" />
        <HomeCard title="制縣等級" description="即將推出" />
      </div>
    </div>
  );
}
