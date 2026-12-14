import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 20000,
    // 測試共用同一個 Firestore 模擬器並會清空資料，檔案之間不可平行。
    fileParallelism: false,
  },
});
