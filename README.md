# CatButler 貓管家

Next.js 16（App Router）+ TypeScript strict + Tailwind，部署於 Firebase App Hosting。

## 開發規範
- 禁用 `any`（ESLint 為 error）；資料結構與 Props 一律明確型別，型別由 zod schema 推導（`src/schemas`）。
- 桌機／手機共用同一套元件與樣式：Tailwind mobile-first，以斷點（`md:`、`lg:`）調整排版；不做分開的元件或樣式表。安全區域用 `safe-px`／`safe-pt`／`safe-pb`。

## 本機開發（PowerShell）
```powershell
npm install
# 建立 .env.local，內容為 Firebase 控制台「網頁應用程式」的 firebaseConfig（JSON 一行）：
# FIREBASE_WEBAPP_CONFIG={"apiKey":"...","authDomain":"...","projectId":"catbutler-app","appId":"..."}
npm run dev
```
檢查：`npm run lint`、`npm run typecheck`、`npm test`（Firestore 規則測試，需 Java）、`npm run build`。部署與 CI 見 project-notes 的 guides/build-and-deploy.md。

## 部署
推到 `main` 即由 App Hosting 自動建置並上線，設定見 `apphosting.yaml`。
