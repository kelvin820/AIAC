# 交接清單：從雲端改到本機開發

2026-12-22 · Claude Code 整理。給使用者本人與下一位 agent（本機的 Claude Code 或 Codex）。逐次工作紀錄仍寫在 [`HANDOFF.md`](HANDOFF.md)，規則以 [`AGENTS.md`](../AGENTS.md) 為準。本檔不含任何金鑰或真實健康資料。

## 1. 現況一覽

| 項目 | 狀態 |
|---|---|
| `main` | `e8bcd51`（PR #14），`node --test` 149 項通過，試用版可建置 |
| 雲端試用版 | https://aiac-teal.vercel.app （Vercel 專案 `aiac`，CKM 團隊；先登入 Vercel，再用 `aiac`＋試用密碼） |
| 公開示範版 | https://kelvin820.github.io/AIAC/ （GitHub Pages，示範資料、不連外） |
| 舊版 MVP 預覽 | https://aiac-git-claude-mvp-snapshot-ckm13.vercel.app （分支 `claude/mvp-snapshot`，只供參考） |
| AI 教練（雲端） | NVIDIA `nvidia/nemotron-3.5-super-vl-120b-a12b`，關閉思考，約 10 秒回覆 |

主要功能都已在 `main`：今日處方（強度預算、替代運動、推薦路線、出發環境、熱修正）、intervals.icu 同步與閾值帶入、跑後校正、表現、目標、訓練計畫、結構化課表、健康、壺鈴。演算法與核准狀態見 [`ALGORITHMS.md`](ALGORITHMS.md)，產品設計見 [`PRODUCT_CORE.md`](PRODUCT_CORE.md)。

## 2. 本機環境準備（一次性）

- [ ] **Node.js 24 以上**、**pnpm 11.25.0**（與 CI 相同）。沒有 pnpm 可用 npm，但不要提交 `package-lock.json`。
- [ ] 取得最新程式：

```bash
git fetch origin
```

```bash
git switch main && git pull origin main
```

- [ ] 原本 Windows 的 AIAC 目錄還有 Codex 舊的未提交改動（見 `HANDOFF.md` 2026-11-15 Codex 那則）。**建議另開乾淨目錄或工作樹**，不要在舊目錄直接 pull：

```bash
git worktree add ../AIAC-local origin/main
```

- [ ] 安裝依賴並確認起點是綠的：

```bash
pnpm install --frozen-lockfile
```

```bash
node --test
```

- [ ] 建立本機 `.env`（照 `.env.example`；**不可提交**）：

| 變數 | 填什麼 |
|---|---|
| `INTERVALS_API_KEY` | intervals.icu → Settings → Developer Settings 的 API Key |
| `INTERVALS_ATHLETE_ID` | 你的運動員 ID（`i` 開頭），或填 `0`（代表金鑰本人，已驗證可用） |
| `GARMIN_PERSONAL_API_KEY` | 選填，要抓 Garmin 原始 FIT 才需要 |
| `STRAVA_CLIENT_ID`／`STRAVA_CLIENT_SECRET` | 選填，要接 Strava 才需要 |

- [ ] 啟動並開 http://127.0.0.1:3140 ：

```bash
node --env-file-if-exists=.env server.mjs
```

## 3. 本機第一次使用

本機資料存在 `data/state.json`（不提交），和雲端版的 Neon 資料庫**互相獨立**。

1. 「資料」分頁 → intervals.icu「補抓」最近 1 年。
2. 「我」分頁 → 「intervals.icu 的設定」按「帶入表單」→「儲存訓練閾值」（含臨界速度模型算出的臨界配速）。
3. 首頁 → 「從 intervals.icu 建立路線庫」（每次 15 筆，按到讀完）→「取得出發時段天氣」。
4. 「我」分頁 → 跑後校正 →「讀取當天天氣」。
5. AI 教練：「資料 → 教練與額度」選「使用自己的 LLM API Key」，Base URL `https://integrate.api.nvidia.com/v1`、模型 `nvidia/nemotron-3.5-super-vl-120b-a12b`，貼 NVIDIA Key（存在本機 `data/vault.enc`）。
   - ⚠️ **已知缺口**：「關閉思考」目前只能用雲端環境變數 `AIAC_LLM_DISABLE_THINKING=1` 開，**本機設定頁沒有這個選項**。本機用 Nemotron 時回覆可能較慢或答案被思考過程吃掉。建議下一步在設定頁加一個勾選框（`connections.llm.disableThinking`，`providers.mjs` 已支援）。

## 4. 雲端（Vercel）設定清單

不用動也能繼續用；本機開發推到 `main` 會自動部署。

| 項目 | 值或位置 |
|---|---|
| 專案 | `aiac`（CKM 團隊），連 GitHub `main`；**框架必須是 Other**（被判成 Node 會全站 500） |
| 建置 | `vercel.json`：`node scripts/build-demo.mjs --cloud`、輸出 `dist`、`api/aiac.js` `maxDuration: 120`、每日 21:00 UTC（台北 05:00）排程同步 |
| 資料庫 | Neon `neon-copper-window`（`DATABASE_URL` 等由整合自動產生） |
| FIT 儲存 | 私有 Blob `aiac-fit-private`（`BLOB_READ_WRITE_TOKEN`；可在後台改為 Sensitive 類型） |
| 使用者自填 | `AIAC_PREVIEW_PASSWORD`、`INTERVALS_API_KEY`、`AIAC_LLM_API_KEY` |
| 已設定 | `INTERVALS_ATHLETE_ID=0`、`CRON_SECRET`、`AIAC_LLM_BASE_URL`、`AIAC_LLM_MODEL`、`AIAC_LLM_DISABLE_THINKING=1` |
| 保護 | 團隊預設 Vercel Authentication（所有 `.vercel.app` 網址先登入 Vercel），再加 AIAC 試用密碼 |

改環境變數後要**重新部署**才生效。細節見 [`CLOUD_PREVIEW.md`](CLOUD_PREVIEW.md)。

## 5. 金鑰放在哪裡（只列位置，不列內容）

| 金鑰 | 本機 | Vercel | Claude 雲端工作環境 |
|---|---|---|---|
| intervals.icu | `.env` | 環境變數 | 網路密鑰（`intervals.icu`） |
| NVIDIA | `data/vault.enc`（從設定頁填） | 環境變數 | 網路密鑰（`integrate.api.nvidia.com`） |
| AIAC 試用密碼 | 不需要 | 環境變數 | — |

- [ ] **改到本機後可清掉 Claude 雲端工作環境的兩把網路密鑰**（claude.ai 環境設定 → Network secrets）。預設環境另放行了 `api.open-meteo.com`、`air-quality-api.open-meteo.com`、`archive-api.open-meteo.com`，留著無妨。
- 規則不變：金鑰不貼聊天、不進 GitHub、不寫進 `state.json` 或日誌。

## 6. GitHub 分支清理

刪除遠端分支在雲端環境會斷線，請到 https://github.com/kelvin820/AIAC/branches 手動刪：

- [ ] 已合併、可刪：`claude/eloquent-meitner-mz160y`、`claude/aiac-next`（若還在）、`claude/vercel-deploy-notes`、`claude/llm-nvidia`、`claude/llm-nemotron`、`claude/coach-wording`、`claude/push-check`（若還在）
- [ ] 舊提交含少量真實訓練數字、已用 squash 避免進 `main`：`claude/eloquent-meitner-mz160y`、`claude/aiac-next` **優先刪**
- [ ] `claude/mvp-snapshot`：看完舊版就可刪（刪了預覽網址也會失效）
- `codex/*` 分支：由使用者或 Codex 決定，內容都已進 `main`

## 7. 未完成與建議下一步

| 優先 | 項目 | 說明 |
|---|---|---|
| 高 | 本機「關閉思考」選項 | 見第 3 節 |
| 高 | 更新 `AGENTS.md` 金鑰紅線 | 目前寫「只存在 `data/vault.enc`」，雲端版改用 Vercel 環境變數，需補一句 |
| 中 | 教練回答用詞 | 提示詞已要求不提模型、不用英文欄位名，需實際觀察幾天 |
| 中 | R17 跑後校正第二版 | 坡度敏感度與怕熱程度分開，需 ≥ 20 筆合格輕鬆跑 |
| 中 | `ALGORITHM_REVIEW.md` | A1 心率負荷、B3 課表強度、D1 準備度仍「待核准」 |
| 中 | 教練風格 | `COACH_STYLES.md` 三種風格待使用者選定 |
| 低 | OSM 自動產生新路線 | 先研究（人行道、照明、安全） |
| 低 | Garmin 健康資料、手錶課表匯出、FIT 功率曲線 | 見 `NEXT_STEPS.md` S7–S8 |

## 8. 本機開發日常（Codex 與 Claude Code 都一樣）

1. 開工：`git fetch origin`、從最新 `main` 開分支（`claude/<主題>` 或 `codex/<主題>`），讀 `HANDOFF.md` 最上面幾則，跑 `node --test`。
2. 一次一個主題；兩個 agent 不要同時大改 `public/app.js`、`server.mjs`、`public/style.css`。
3. 新的運動生理計算先登記 `ALGORITHMS.md` 並取得核准。
4. 收工：`node --test` 全過；改 `public/` 或 `scripts/` 再跑 `node scripts/build-demo.mjs`；在 `HANDOFF.md` 最上方加一則；commit、push 到自己的分支。
5. 合併到 `main` 由使用者決定（目前慣例：PR 後 squash 合併，合併即部署 Vercel 與 GitHub Pages）。

本機的好處：可直接讀 `.env` 與 `data/`、不受雲端代理 30 秒逾時限制，能直接測 NVIDIA 等較慢的服務。
