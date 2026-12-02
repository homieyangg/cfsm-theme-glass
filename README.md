# CFSM 繁體中文主題

CF-Server-Monitor 第三方主題。左側主機清單、右側內容的設定面板式版面，介面文字為 zh-TW。純 HTML / CSS / classic JS，無建置步驟、無 npm 依賴，無外部 CDN 與字型。

## 使用方式

1. 把本 repo 推到 GitHub。
2. 後台「外觀設定」的主題網址填入（建議用 40 位 commit SHA，Worker 會長期快取且瀏覽器 immutable）：

   `https://github.com/<owner>/<repo>/tree/<commit-sha>/theme`

3. 站台標題、背景圖、淺色 / 深色偏好都在後台外觀設定。主題不內建背景圖：未設定背景圖時是純色面板，設定後側欄與內容區自動變成半透明毛玻璃。未設定偏好時預設淺色，訪客可在側欄底部切換系統 / 淺色 / 深色。
4. 延遲節點名稱來自 `/api/config` 的 `custom_ct_name` / `custom_cu_name` / `custom_cm_name` / `custom_bd_name` 與 `node_1_name`~`node_4_name`。台灣節點在後台把四個名稱改為中華電信、台灣大哥大、遠傳、學術網路即可。
5. 跨網域部署（`apiBase` meta）時，每個 Worker 需設定 `CORS_ALLOWED_ORIGINS`。

台灣旗幟使用主題內建的 `assets/flags/tw.svg`（上游 `/flags/tw.svg` 內容為中華人民共和國國旗）。

選用的 `theme_options`（唯讀，缺省有預設值）：`blur`（0~60，有背景圖時的毛玻璃模糊 px，預設 36）。

## 版面

- 側欄：總覽，加上依群組列出的主機。需要留意的主機在名稱右側以文字標示（離線、CPU 98%、延遲逾時等）。
- 總覽：資源清單（CPU、記憶體、磁碟、網路）與延遲清單（各節點最近 2 小時走勢、目前值、遺失率）。後台關閉三網詳情時不顯示延遲清單。
- 主機頁（`#/server/<id>`）：目前狀態、延遲、系統、主機資訊、流量、歷史圖表（10 分鐘到 7 天）。
- 寬度 880px 以下收起側欄，總覽清單就是導覽，外觀切換移到頁尾。

狀態一律是純文字，只有需要留意的數值上色：

| 對象 | 橘 | 紅 |
| --- | --- | --- |
| CPU、記憶體、磁碟 | 80% 以上 | 95% 以上 |
| 封包遺失率 | 大於 0 | 5% 以上 |
| 延遲探測 | | 逾時（延遲數值本身不上色） |
| 側欄的主機標示 | 資源 80% 以上、探測逾時、遺失 5% 以上 | 離線、資源 95% 以上 |

## 預覽

`dev/preview.html` 以 mock 的 fetch / WebSocket 載入主題，可直接用 `file://` 開啟，預設資料是四台實機的近似值。`dev/` 不屬於主題產物。網址參數：

| 參數 | 作用 |
| --- | --- |
| `theme=dark\|light` | 訪客選擇的外觀（寫入 localStorage） |
| `pref=auto\|dark\|light` | 站台預設外觀（`preferred_theme`） |
| `state=edge` | 邊界狀況：一台離線、一個節點逾時與遺失、CPU 與記憶體偏高、磁碟偏高、超長名稱、未設定的節點 |
| `state=empty` | 沒有任何主機 |
| `bg=mock` | 模擬後台設定的背景圖（毛玻璃模式） |
| `anon=1` | 匿名，超過 24 小時的歷史回 401 |
| `lat=0` | 關閉三網詳情 |
| `wsmin=<分鐘>` | `frontend_ws_timeout_minutes` |
| `fail=config\|servers` | 對應的 API 回 500 |
| `debug=1` | 在頁面底部列出主題發出的所有請求 |

主機頁範例：`dev/preview.html?theme=dark#/server/oracle-tokyo`。

## 完工自查對照

| 項目 | 做法 |
| --- | --- |
| 只用允許的 API | 只呼叫 `/api/config`、`/api/servers`、`/api/history/all`、`/api/ws`，另有 flags 與 os-icons 靜態檔。不呼叫 `/api/server` 與 `/api/theme_options` |
| config / servers 只查一次 | config 啟動時一次（Turnstile 驗證完成後依流程補一次）；servers 載入時一次，之後只有分頁從隱藏恢復時補一次，切換總覽與主機頁不重查；全專案無 `setInterval` |
| 即時刷新走 WS | 整頁共用一條 `subscribe=all` 並送 ids。主機頁是同一頁的右側內容，側欄仍即時顯示全部主機，所以比照「首頁彈窗詳情復用 `subscribe=all`」，不另開 `subscribe=<id>` |
| 走勢小圖不查歷史 | 只用 `servers[].ping` 視窗，WS 帶 ping 時在記憶體追加；`show_three_net_details !== true` 或視窗為空時不畫 |
| 歷史只走 history/all | 進入主機頁查一次預設 0.167，之後僅使用者切換範圍才請求；每台每個範圍 5 分鐘記憶體快取，10 分鐘範圍由 WS 資料接續；ping / loss 取自同一份資料 |
| visibilitychange | 隱藏時關 WS，顯示時補一次 `/api/servers` 再重連 |
| 節流 | 訊息先進記憶體，每秒最多合併渲染一次；數字 tabular-nums，更新只改文字與寬度 |
| ping / loss 三態 | `false` 不顯示（清單中以「–」佔位）、`null` 顯示「逾時」（走勢留紅色刻度、圖例保留）、`0` 正常顯示 |
| 增量合併 | 只覆寫有值的欄位，缺少的欄位保留舊值 |
| 管理入口 | 只連到 `/admin#/admin`，無登入頁；401 清 JWT 並導向後台，不 reload |
| 產物 | `theme/` 只有 `index.html` 與 `assets/` |
| 標題 / 背景 / 外觀 | 標題、背景圖、`preferred_theme` 來自後台；介面語言固定 zh-TW，不跟 `default_language` |
| Turnstile / 私有站 | 依 `turnstile_enabled`、`is_public`、`authorization` 驅動；私有站未授權時導向後台；驗證憑證存 localStorage 並以 `X-Turnstile-Verified` 重用；403 不自動重整，改顯示手動重新整理 |
| 重連 / 逾時 | 指數退避（1s 起，上限 30s，最多 10 次）；`frontend_ws_timeout_minutes` 到時中斷並詢問，按「繼續」才建立新連線並重新計時 |
| Powered by | 頁尾連結 `Powered by CF Server Monitor`，title 帶版本 |

不適用：GitHub Actions / Pages 建置（無建置步驟）。公開 / 私有 × Turnstile 的四種組合、Worker 實際注入的背景圖、跨網域多個 `apiBase` 需在實際站台上實測。
