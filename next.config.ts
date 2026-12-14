import type { NextConfig } from "next";

/** 這次建置的版本號：同時作為 Next 的 buildId 與前端的 NEXT_PUBLIC_BUILD_ID（單一來源）。 */
const buildId = Date.now().toString(36);

const nextConfig: NextConfig = {
  generateBuildId: () => buildId,
  // App Hosting 在建置與執行時會自動提供 FIREBASE_WEBAPP_CONFIG（JSON 字串）。
  // 本機請在 .env.local 設定同名變數，全專案只有這一條來源。
  env: {
    NEXT_PUBLIC_FIREBASE_CONFIG: process.env.FIREBASE_WEBAPP_CONFIG,
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
};

export default nextConfig;
