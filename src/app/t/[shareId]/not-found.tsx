import { Card } from "@/components/ui/card";

/** 分享連結失效時的頁面：不論是關閉、刪除還是從沒存在過，訪客看到的都一樣，不洩漏任何資訊。 */
export default function SharedTripVoid() {
  return (
    <main className="safe-px safe-pt safe-pb mx-auto flex min-h-dvh max-w-2xl items-center justify-center">
      <Card className="!rounded-3xl bg-white p-6 text-center !shadow-[5px_5px_0_var(--foreground)]">
        <h1 className="text-2xl font-black">該旅程已消失在虛空</h1>
        <p className="mt-2 text-sm">這條連結已經失效，可能是分享者關閉了分享，或旅程已被刪除。</p>
      </Card>
    </main>
  );
}
