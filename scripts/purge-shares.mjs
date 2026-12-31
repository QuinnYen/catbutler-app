// 每日排程（.github/workflows/purge-shares.yml）：刪除過期或孤立的分享連結紀錄。
// 過期：關閉（切回私人）超過寬限期。孤立：旅程已不存在（永久刪除）。
// 每次最多處理 SCAN_LIMIT 筆，不開長連線；用法：node scripts/purge-shares.mjs
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** 須與 src/schemas/trip-input.ts 的 SHARE_GRACE_DAYS 一致（測試會比對）。 */
export const SHARE_GRACE_DAYS = 7;
export const SCAN_LIMIT = 1000;
const GRACE_MS = SHARE_GRACE_DAYS * 24 * 60 * 60 * 1000;

/** @returns 刪除的筆數與掃描的筆數 */
export async function purgeShares(db, now) {
  const snap = await db.collection("shares").limit(SCAN_LIMIT).get();
  const tripRefs = snap.docs.map((doc) => db.collection("users").doc(doc.get("uid")).collection("trips").doc(doc.get("tripId")));
  const trips = tripRefs.length === 0 ? [] : await db.getAll(...tripRefs);
  let deleted = 0;
  for (const [i, doc] of snap.docs.entries()) {
    const closedAt = doc.get("closedAt");
    const expired = closedAt !== null && closedAt.toMillis() + GRACE_MS <= now;
    const trip = trips[i];
    const orphan = !trip.exists;
    if (!expired && !orphan) continue;
    const batch = db.batch();
    batch.delete(doc.ref);
    // 旅程還在時，一併清掉旅程上的連結代碼，之後重新開啟才會產生新連結。
    if (trip.exists && trip.get("shareId") === doc.id) batch.update(trip.ref, { shareId: null });
    await batch.commit();
    deleted += 1;
  }
  return { deleted, scanned: snap.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: "catbutler-app" });
  const result = await purgeShares(getFirestore(app), Date.now());
  const line = `purge-shares: scanned ${result.scanned}, deleted ${result.deleted}`;
  console.log(line);
  // 在 GitHub Actions 的執行摘要頁顯示結果。
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Purge shares\n\n- 掃描 ${result.scanned} 筆\n- 刪除 ${result.deleted} 筆\n`);
}
