import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // App Hosting 在建置與執行時會自動提供 FIREBASE_WEBAPP_CONFIG（JSON 字串）。
  // 本機請在 .env.local 設定同名變數，全專案只有這一條來源。
  env: {
    NEXT_PUBLIC_FIREBASE_CONFIG: process.env.FIREBASE_WEBAPP_CONFIG,
  },
};

export default nextConfig;
