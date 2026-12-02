# CFSM 玻璃擬態主題（繁體中文）

CF-Server-Monitor 第三方主題。純 HTML / CSS / classic JS，無建置步驟、無 npm 依賴，無外部 CDN 與字型。介面文字為 zh-TW。

## 使用方式

1. 把本 repo 推到 GitHub。
2. 後台「外觀設定」的主題網址填入（建議用 40 位 commit SHA，Worker 會長期快取且瀏覽器 immutable）：

   `https://github.com/<owner>/<repo>/tree/<commit-sha>/theme`

3. 背景圖、站台標題、淺色 / 深色偏好都在後台外觀設定。後台未設定背景圖時使用主題內建的 `theme/assets/bg.webp`；未設定偏好時預設淺色。
4. 延遲節點名稱來自 `/api/config` 的 `custom_ct_name` / `custom_cu_name` / `custom_cm_name` / `custom_bd_name` 與 `node_1_name`~`node_4_name`。台灣節點在後台把四個名稱改為中華電信、台灣大哥大、遠傳、學術網路即可。
5. 跨網域部署（`apiBase` meta）時，每個 Worker 需設定 `CORS_ALLOWED_ORIGINS`。

首頁卡片上方有群組分頁（依伺服器的群組欄位）。台灣旗幟使用主題內建的 `assets/flags/tw.svg`（上游 `/flags/tw.svg` 內容為中華人民共和國國旗）。

選用的 `theme_options`（唯讀，缺省有預設值）：`blur`（0~40，毛玻璃模糊 px）、`cardMinWidth`（260~560，卡片最小寬度 px）。

## 預覽

`dev/preview.html` 以 mock 的 fetch / WebSocket 載入主題，可直接用 `file://` 開啟。網址參數：`theme=dark|light`、`bg=1`（模擬背景圖）、`anon=1`（匿名，超過 24 小時歷史回 401）。`dev/` 不屬於主題產物。

## 完工自查對照

| 項目 | 做法 |
| --- | --- |
| 只用允許的 API | 只呼叫 `/api/config`、`/api/servers`、`/api/server`、`/api/history/all`、`/api/ws`，另有 flags 與 os-icons 靜態檔 |
| config / servers 只查一次 | config 啟動時一次（Turnstile 驗證完成後依流程補一次）；servers 首頁進入時一次，從詳情頁返回時資料超過 5 分鐘才重查；全專案無 `setInterval` |
| 即時刷新走 WS | 首頁 `subscribe=all` 並送 ids；詳情頁 `subscribe=<id>` |
| 卡片小圖不查歷史 | 只用 `servers[].ping` 視窗，WS 帶 ping 時在記憶體追加 |
| 詳情歷史只走 history/all | 預設 0.167，僅使用者切換範圍才請求（5 分鐘記憶體快取），ping / loss 取自同一份資料 |
| visibilitychange | 隱藏時關 WS，顯示時補一次 REST 再重連 |
| 首頁節流 | 訊息先進記憶體，每秒最多合併渲染一次；數字 tabular-nums，狀態切換只改文字與透明度 |
| ping / loss 三態 | `false` 不顯示、`null` 顯示「逾時」（圖例保留）、`0` 正常顯示 |
| 增量合併 | 只覆寫有值的欄位，缺少的欄位保留舊值 |
| 管理入口 | 只連到 `/admin#/admin`，無登入頁；401 清 JWT 並導向後台，不 reload |
| 產物 | `theme/` 只有 `index.html` 與 `assets/` |
| 標題 / 背景 / 外觀 | 標題、背景圖、`preferred_theme` 來自後台；介面語言固定 zh-TW，不跟 `default_language` |
| Turnstile / 私有站 | 依 `turnstile_enabled`、`is_public`、`authorization` 驅動；驗證憑證存 localStorage 並以 `X-Turnstile-Verified` 重用；403 不自動重整，改顯示手動重新整理 |
| 重連 / 逾時 | 指數退避（1s 起，上限 30s，最多 10 次）；`frontend_ws_timeout_minutes` 到時中斷並詢問，不靜默重連 |
| Powered by | 頁尾連結 `Powered by CF Server Monitor`，title 帶版本 |

不適用：GitHub Actions / Pages 建置（無建置步驟）。四種公開 / 私有 × Turnstile 組合需在實際站台上實測。
