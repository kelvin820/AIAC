# 第三方程式碼與素材

AIAC 借用或改寫的第三方內容。新增借用時，在借用的檔案頂端註明出處與「已修改」，並在此列出。

## Coach Watts

- 來源：https://github.com/watt-mind/coach（commit `4d8d65c`）
- 授權：Apache License 2.0，Copyright Coach Watts contributors。授權全文：https://www.apache.org/licenses/LICENSE-2.0
- 借用內容：訓練負荷計算的公式與取用順序（功率 TSS、心率 HRSS、心率估算、時間估算）、CTL／ATL／TSB 計算、TSB 狀態分級。出處檔案為 `server/utils/normalize-tss.ts`、`server/utils/training-stress.ts`、`docs/02-features/analytics/training-stress-metrics.md`。
- AIAC 的修改：改寫為瀏覽器可用的純函式（`src/training-load.mjs`）；新增跑步配速分數；每筆分數附來源與可信度；逐日計算含無訓練日；未使用 Coach Watts 的名稱、標誌或品牌色。
- 另借用：目標的四種類型與欄位（Coach Watts `prisma` Goal 模型、`docs/02-features/goals`），改寫為 `src/goals.mjs`，進度改由 AIAC 資料自動計算並標示來源。
- 另借用：訓練計畫的週目標規則（Coach Watts `server/utils/plans/week-targets.ts`：恢復週 × 0.6、Peak 區塊逐週減量、近 4 週平均 × 1.2 的起始上限與每負荷週 × 1.1、240 分鐘下限），改寫為 `src/training-plan.mjs`，加上跑步的每日安排、預覽確認與受保護日。
- 另借用：結構化課表的步驟格式與「重複組必須含恢復步驟」規則（Coach Watts `server/utils/structured-workout-validation.ts`），改寫為 `src/workout-structure.mjs`，加上跑步模板、配速／心率／RPE 目標與執行比對。
- 另借用：健康紀錄欄位與「以 HRV 和安靜心率估算準備度」的概念（Coach Watts `prisma` Wellness 模型、`fitness` 頁），改寫為 `src/wellness.mjs`，以個人 28 天基準的具名警訊取代分數。
- 另借用：intervals.icu API 的端點、認證方式與欄位對應（Coach Watts `server/utils/intervals.ts`、`services/intervalsService.ts`），改寫為 `src/intervals.mjs`。
- 規劃中的借用（尚未實作）見 `docs/COACH_WATTS_ADOPTION.md`。

## 字體

- Archivo（`public/assets/fonts/archivo-latin.woff2`）：SIL Open Font License 1.1，授權見同目錄 `Archivo-OFL.txt`。

## MakeHuman／MPFB 人體模型

- 用途：肌力示範的人體網格與骨架（`public/body/`）。
- 來源：[MPFB 2.0.18](https://extensions.blender.org/add-ons/mpfb/)，模型資產採 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。只使用輸出的模型，未包含 MPFB 的 GPL 程式碼。
- 肌肉分布、纖維紋理、發力部位圖與動作皆為 AIAC 自製，製作方式見 `scripts/body/README.md`。
- 未使用 MoveKit 的影片、圖片或模型。

## MoveKit Exercise Database

- 用途：動作名稱、肌群、器材與難度（`public/exercises.json`，711 個動作）。
- Exercise data by MoveKit (https://movekit.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 來源：[movekit-dev/exercise-database](https://github.com/movekit-dev/exercise-database) `v1.0.20261222`。
- 俯臥 T 字上舉、俯臥 W 字下拉、反向雪天使為 AIAC 自編，不是 MoveKit 資料。
- 修改：只保留部分欄位，名稱轉為繁體中文並調整用語，14 個缺少中文的名稱由 AIAC 補譯。以 `scripts/import-exercises.mjs` 產生。
- 影片、海報與教學文字不在授權範圍，未使用。精選清單的要領與常見錯誤由 AIAC 撰寫。

## MediaPipe（姿勢辨識）

- 用途：鏡頭跟練時在瀏覽器內辨識關節位置。只在使用者開啟鏡頭時下載，檔案由 AIAC 自行提供，不連到 Google。
- 程式：npm 套件 [`@mediapipe/tasks-vision`](https://www.npmjs.com/package/@mediapipe/tasks-vision) `0.10.21`，Apache License 2.0。**固定此版本，不要直接升級**：1.5.0 會把使用統計送到 Google，與 AIAC 的隱私承諾衝突。
- 模型：`public/models/pose_landmarker_lite.task`（Pose Landmarker lite，float16），Apache License 2.0，未修改。SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`。
- 授權全文：https://www.apache.org/licenses/LICENSE-2.0

## OpenCC（opencc-js）

- 用途：只在匯入資料時把簡體轉為繁體，不隨 App 發布。授權見 npm 套件 `opencc-js` 1.4.2。
