# AIAC 在 Cloudflare

網址：`https://aiac.daydayinc.com`（個人版，要登入）、`https://aiac.daydayinc.com/demo/`（免登入試用，資料只在瀏覽器）。

舊站 `https://aiac-teal.vercel.app` 與 GitHub Pages 試用版都沒有更動，驗收前照常使用。

## 對照

| 功能 | Vercel | Cloudflare |
|---|---|---|
| 網頁檔案 | `dist/` | 靜態檔 `dist-cloudflare/`，試用版放在 `/demo/` |
| `/api/*` | `api/aiac.js` | `worker/aiac.mjs`，兩邊共用 `src/cloud-handler.mjs` |
| 訓練資料（一整份 JSON） | Neon Postgres | D1 `aiac`（`src/d1-store.mjs`，一格上限 2 MB，所以分段存） |
| 同時只處理一個更新 | Postgres 交易鎖 | D1 的 `aiac_lock`，150 秒沒放開會自動失效 |
| FIT 原始檔 | 私有 Blob | R2 `aiac-fit`（`src/r2-fit-store.mjs`），**尚未開通** |
| 每日同步 21:00 UTC | `/api/cron` 加 `CRON_SECRET` | Cron Trigger 直接執行，沒有對外網址，不需要金鑰 |
| 安全標頭 | `vercel.json` | `src/security-headers.mjs`（測試會比對兩邊相同），另加 HSTS 與 noindex |

**不搬**：Strava、Garmin 直連、MCP、畫面填 Key、全部重設。這些在 Vercel 版本來就關閉，只有本機版能用。

2026-11-28 到 12-26 的 Vercel 流量：每日同步 28 次成功；其他 API 請求都是未登入（401），沒有人成功登入，也沒有匯入 FIT 或使用教練。更早的紀錄查不到。

## 金鑰

在 PowerShell 逐行執行。每行會停下來等你貼上，畫面不顯示內容。完成後立即生效。

| 名稱 | 沒有時 |
|---|---|
| `AIAC_PREVIEW_PASSWORD`（自訂，至少 16 字元；帳號固定 `aiac`） | 整個個人版停用，顯示「尚未設定登入密碼」 |
| `INTERVALS_API_KEY` | 同步停用，其他照常 |
| `AIAC_LLM_API_KEY` | 教練使用示範模式 |

```powershell
npx --yes wrangler@4.177.0 secret put AIAC_PREVIEW_PASSWORD --name aiac
npx --yes wrangler@4.177.0 secret put INTERVALS_API_KEY --name aiac
npx --yes wrangler@4.177.0 secret put AIAC_LLM_API_KEY --name aiac
```

`DATABASE_URL`、`CRON_SECRET`、`BLOB_READ_WRITE_TOKEN` 在 Cloudflare 用不到。模型名稱等非機密設定在 `wrangler.jsonc`。

## 搬舊資料

**活動與健康資料可以不搬**：登入後到「更多 → 資料同步、AI 設定與備份」，按「立即同步」（最近 90 天）或「補抓」（最長 1 年），從 intervals.icu 重新讀取。
個人設定、目標、對話、肌力紀錄等只存在舊資料庫，需要時選一種方式：

1. **畫面上的備份**（記得舊站密碼時）：舊站「更多 → 教練日誌 → 備份、還原與資料管理 → 下載備份」，到新站同一處「從備份還原」。上限 4 MB。不含路線庫、天氣與同步狀態，這些可重新讀取。
2. **直接搬資料庫**（完整、不需要舊站密碼）：
   1. 在 AIAC 資料夾建立 `.env.migration`，內容一行 `DATABASE_URL=...`。值在 Vercel → Storage → Neon 資料庫的連線設定。要連 FIT 一起搬，再加一行 `BLOB_READ_WRITE_TOKEN=...`。
   2. 匯出（只讀取舊資料庫）：`node --env-file=.env.migration scripts/migrate/export-vercel.mjs`
   3. 匯入：`node scripts/migrate/import-cloudflare.mjs --remote --skip-fit`（R2 開通並有搬 FIT 時，不加 `--skip-fit`）
   4. 比對兩次印出的筆數。新站已有資料時會拒絕匯入；加 `--replace` 會先備份再取代。
   5. 驗收後刪除 `.env.migration` 與 `migration-data/`，裡面有密碼和健康資料。兩者都不進 Git。

**瀏覽器裡的紀錄**跟著網址走：

- GitHub Pages 試用版：在舊網址下載備份，到 `/demo/` 還原，位置同上。摘要只列課表、活動與壺鈴筆數，肌力紀錄也包含在內。
- 雲端版在手機離線記錄、還沒上傳的組數：搬家前先連網打開舊站一次，讓它上傳。
- 休息秒數與提示音要重新選。手機主畫面要重新加入。

## 部署

```powershell
npx -y pnpm@11.25.0 install --frozen-lockfile
node --test
node scripts/build-cloudflare.mjs
npx --yes wrangler@4.177.0 deploy
```

資料表有變更時，部署前先執行 `npx --yes wrangler@4.177.0 d1 migrations apply aiac --remote`。

本機測試：建立 `.dev.vars`（不進 Git），兩行 `AIAC_PREVIEW_PASSWORD=自訂測試密碼`、`AIAC_ORIGIN=http://127.0.0.1:8787`，再執行：

```powershell
npx --yes wrangler@4.177.0 d1 migrations apply aiac --local
npx --yes wrangler@4.177.0 dev --ip 127.0.0.1 --port 8787
```

重新建置後要重開 `wrangler dev`，否則檔案會變成 404。少了 `AIAC_ORIGIN` 這行，本機會一直被轉址。

- **開放搜尋引擎**：刪掉 `src/security-headers.mjs` 的 `X-Robots-Tag`，重新建置與部署。
- **開通 FIT**：在 Cloudflare 後台啟用 R2（要綁付款方式，10 GB 內免費），執行 `npx --yes wrangler@4.177.0 r2 bucket create aiac-fit`，打開 `wrangler.jsonc` 的 `r2_buckets`，再部署。

## 退回

- 退回舊站：直接使用 `https://aiac-teal.vercel.app`。它和舊資料庫沒有更動。**兩邊的紀錄不會互相同步**，請只在其中一邊記錄。
- 退回上一個 Cloudflare 版本：`npx --yes wrangler@4.177.0 rollback --name aiac`
- 資料救援：D1 可用 Time Travel 回到免費版 7 天內的任一時間：`npx --yes wrangler@4.177.0 d1 time-travel info aiac`

## 注意

- **帳號目前是免費方案**，每次請求只有 10 毫秒運算時間。在本機量到：讀取一次資料，90 筆活動約 3 毫秒、365 筆約 8 毫秒；程式剛啟動的第一次約 50–80 毫秒，解析一個小 FIT 檔約 50 毫秒。日常使用多半夠，但第一次開啟、補抓一年資料與匯入 FIT 可能出現錯誤 1102。常遇到時需要每月 5 美元的付費版。
- **網頁加了 `no-transform`**，Cloudflare 不會加入流量統計。安全規則本來就會擋掉它；而且離線功能會比對檔案內容，網頁被改過就存不進手機。
- Workers 不接受 `redirect:'error'`，帶金鑰的請求一律用 `src/direct-fetch.mjs`。
