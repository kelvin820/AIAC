# 交接：AIAC 已搬到 Cloudflare

更新：2026-12-27。**這份是搬家現況的依據**，和舊文件衝突時以這份為準。

| | |
| --- | --- |
| Cloudflare 網址 | <https://aiac.daydayinc.com>（個人版）、<https://aiac.daydayinc.com/demo/>（免登入試用） |
| 開發資料夾 | `D:\Development\AIAC\.claude\worktrees\cloudflare-027279` |
| 分支 | `claude/cloudflare-027279`，已推上 GitHub 同名分支 |
| 舊站 | <https://aiac-teal.vercel.app>，2026-12-28 已暫停（資料還在，可在 Vercel 按 Unpause 恢復） |
| 現況 | 試用版運行中；個人版停用，站主決定先放著 |

## 建置與部署

```powershell
npx -y pnpm@11.25.0 install --frozen-lockfile
node --test
node scripts/build-cloudflare.mjs
npx --yes wrangler@4.177.0 deploy
```

部署會直接更新上面的網址，部署前先跑測試。

## 每次改完的流程

站主希望改完後，由 Agent 存到 GitHub，再部署到 Cloudflare。照這個順序：

1. 跑測試，並在本機開起來看過，手機寬度也要看。
2. `git add` 只加這次改的檔案，再 commit。不要加入金鑰、`.env`、`.dev.vars`。
3. 推到開發分支：`git push -u origin claude/cloudflare-027279`。**絕對不要推 `main`，也不要合併到 `main`**，那會部署 Vercel 舊站。推開發分支時，Vercel 可能會另外建一個預覽版，不影響舊站。2026-12-27 這個分支的 Vercel 預覽建置失敗，不用處理，GitHub 上看到紅色叉叉時先確認是不是只有這一項。
   - repo 是 `kelvin820/AIAC`，**公開的**，任何人都看得到程式碼。推之前確認沒有私人資料。
   - 這個分支 2026-12-27 已推上去，之後改完可以直接推，不用再問。
4. 用上面的指令部署，再打開線上網址確認。
5. 有重要改變時更新這份 `handoff.md`。

部署會影響誰：首頁還沒有連過去。舊站 aiac-teal.vercel.app 不會跟著變。

## 用到的 Cloudflare 功能

- Worker `aiac`，和 Vercel 版共用 `src/cloud-handler.mjs`。
- D1 `aiac`：訓練資料。
- 排程：每天台北 05:00 同步 intervals.icu。
- R2 `aiac-fit`：FIT 原始檔，**還沒開通**。

設定檔是 `wrangler.jsonc`。

## 金鑰

都還沒放。名稱、用途和輸入方式在 `docs/CLOUDFLARE.md`：`AIAC_PREVIEW_PASSWORD`、`INTERVALS_API_KEY`、`AIAC_LLM_API_KEY`。

## 以後怎麼開發

1. **只在這個資料夾開發**，目標是 Cloudflare。不要再加新的 Vercel 功能或 Vercel 外掛服務。
2. 優先用付費版內含的功能，不要另接外部服務：

   | 需要 | 用 | 不要用 |
   | --- | --- | --- |
   | 資料庫 | D1（不會因閒置休眠，可回溯 30 天） | Supabase、Neon、Turso |
   | 計數、房間、即時狀態 | Durable Objects | Upstash Redis |
   | 長流程、排程 | Workflows、Cron Triggers | Vercel Workflow、Vercel Cron |
   | 次數上限 | Rate Limiting binding | 自己接 Redis |
   | 圖片處理、AI 畫圖 | Images、Workers AI | sharp、另外付費的圖片 API |
   | 大檔案 | R2（帳號還沒開通，要用先問站主） | Vercel Blob |

3. 能做成靜態檔的就做成靜態檔：不執行程式，免費且不限量。`run_worker_first` 只列真的需要程式的路徑。
4. 使用者 IP 只信任 `cf-connecting-ip`。`x-forwarded-for` 可以造假。
5. 每個執行環境只有 128 MB 記憶體。資料庫連線和等待中的工作不能跨請求共用；離開頁面後還要做完的事，用 Durable Object 或 Workflow。
6. 呼叫 Gemini 時要固定執行地點。Worker 可能在香港執行，而 Gemini 不支援香港，會時好時壞地回 400。做法見 `D:\Development\DailyDigest-cloudflare\wrangler.google.jsonc` 與 `worker/google.ts`。
7. 金鑰由站主自己用 `wrangler secret put 名稱` 輸入。不要貼在對話、程式或 `wrangler.jsonc` 裡。

## 還沒完成

- `claude/home-screen-app` 分支有 2 個 commit 還沒併進來，先合併再繼續開發。
- 個人版要站主設定密碼後才會啟用。
- 帳號已在 2026-12-27 開通付費版，`docs/CLOUDFLARE.md` 裡「免費方案 10 毫秒」的限制已不適用。需要更多運算時，在 `wrangler.jsonc` 設定 `limits.cpu_ms`。

## Vercel 退場

舊資料在 Neon 與 Vercel Blob。搬法在 `docs/CLOUDFLARE.md`。搬完並比對筆數後才能關。

共同規則：切換網址、刪除舊資料、關閉舊站、取消付費，都要站主同意。整體進度在 `D:\Development\DayDay-homepage\MIGRATION.md`。

## 退回

`npx --yes wrangler@4.177.0 rollback --name aiac`，或直接用舊站。兩邊紀錄不會互相同步。
