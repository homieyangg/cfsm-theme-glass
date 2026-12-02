# CFSM 繁體中文主題

CF-Server-Monitor 第三方主題。儀表板式版面：上方是整體數字與世界地圖，下方每台主機一張卡片，介面文字為 zh-TW。純 HTML / CSS / classic JS，無建置步驟、無 npm 依賴，無外部 CDN 與字型。

版面參考 [Emerald 主題](https://github.com/Tokinx/cf-server-monitor-theme-emerald)（MIT）的結構與資訊密度，程式重寫，沒有沿用它的原始碼。地圖的陸地點陣取自 Natural Earth 110m（公有領域），打包在 `assets/map.js`，執行時不下載任何地圖檔。

## 使用方式

1. 把本 repo 推到 GitHub。
2. 後台「外觀設定」的主題網址填入（建議用 40 位 commit SHA，Worker 會長期快取且瀏覽器 immutable）：

   `https://github.com/<owner>/<repo>/tree/<commit-sha>/theme`

3. 站台標題、背景圖、淺色 / 深色偏好都在後台外觀設定。主題不內建背景圖：未設定背景圖時是純色面板，設定後各區塊自動變成半透明毛玻璃。後台沒有指定偏好時用深色，訪客可在頁首切換系統 / 淺色 / 深色（窄螢幕在頁尾）。
4. 延遲節點名稱來自 `/api/config` 的 `custom_ct_name` / `custom_cu_name` / `custom_cm_name` / `custom_bd_name` 與 `node_1_name`~`node_4_name`。台灣節點在後台把四個名稱改為中華電信、台灣大哥大、遠傳、學術網路即可。
5. 跨網域部署（`apiBase` meta）時，每個 Worker 需設定 `CORS_ALLOWED_ORIGINS`。

台灣旗幟使用主題內建的 `assets/flags/tw.svg`（上游 `/flags/tw.svg` 內容為中華人民共和國國旗）。

選用的 `theme_options`（唯讀，缺省有預設值）：`blur`（0~60，有背景圖時的毛玻璃模糊 px，預設 24）。

## 版面

- 首頁上方：六格整體數字（主機數、即時上傳、即時下載、CPU、記憶體、磁碟）與世界地圖。寬度不足以並排時，地圖排在六格上方。
- 地圖依主機的地區代碼標出國旗與即時上傳、下載速率，每個國家一個標記，位置取該國常見的機房城市（美國為 Ashburn）。API 只提供國家代碼，同一國的主機共用標記，速率為線上主機的合計。
- 標籤放得下時帶主機名稱，放不下（手機寬度或主機很多）時只留兩行速率，離線的標記顯示「離線」。標籤的位置依實際寬度計算，不會互相重疊或蓋到其他國旗；仍排不下的標記只留國旗。國旗連到該國的第一台主機。
- 沒有主機帶地區代碼時地圖只有陸地點陣。
- 群組分頁：依後台的群組篩選主機，只有一個群組時不顯示。
- 卡片：CPU、記憶體、磁碟、本月流量四格（有流量額度時第四格是用量條），接著速率、運作時間、費用與到期、標籤，最下面是各延遲節點最近的取樣色條與目前延遲。離線主機保留最後的資源數字並淡化，下半部改成「離線」與最後回報時間。後台關閉三網詳情時不顯示延遲區。
- 表格檢視：同一份資料一台一列，選擇記在瀏覽器。寬度不足時表格在面板內橫向捲動、主機欄固定；880px 以下一律用卡片。
- 主機頁（`#/server/<id>`）：四格目前狀態、系統與網路費用兩塊資訊、各節點延遲、歷史圖表（10 分鐘到 7 天）。延遲與封包遺失率放同一張寬圖，其餘三欄排列，最後一列不滿時由最後一張圖補滿。
- 寬度 880px 以下外觀切換移到頁尾。

狀態一律是純文字，文字只有需要留意的數值上色。用量條與取樣色條的正常色是 CSS 變數 `--fill`（綠），要換成中性色只改這一個值。

| 對象 | 橘 | 紅 |
| --- | --- | --- |
| CPU、記憶體、磁碟、流量額度 | 80% 以上 | 95% 以上 |
| 封包遺失率 | 大於 0 | 5% 以上 |
| 延遲探測 | | 逾時（延遲數值本身不上色） |
| 取樣色條的格子 | 該次取樣有遺失 | 該次取樣逾時 |
| 到期 | 剩 7 天以內 | 已過期 |
| 首頁主機格的提示 | 「N 台需要留意」：資源 80% 以上、探測逾時、遺失 5% 以上 | 「N 台離線」 |

## 預覽

`dev/preview.html` 以 mock 的 fetch / WebSocket 載入主題，可直接用 `file://` 開啟，預設資料是四台實機的近似值。`dev/` 不屬於主題產物。網址參數：

| 參數 | 作用 |
| --- | --- |
| `theme=dark\|light` | 訪客選擇的外觀（寫入 localStorage） |
| `pref=auto\|dark\|light` | 站台預設外觀（`preferred_theme`）；不帶時為未指定，主題用深色 |
| `state=edge` | 邊界狀況：一台離線、一個節點逾時與遺失、CPU 與記憶體偏高、磁碟偏高、超長名稱、未設定的節點 |
| `state=many` | 十六台主機、十四個國家，含同國兩台與一台離線，用來看地圖與列表在主機多時的樣子 |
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
| 即時刷新走 WS | 整頁共用一條 `subscribe=all` 並送 ids。主機頁是同一頁內的檢視，回首頁不重連，所以比照「首頁彈窗詳情復用 `subscribe=all`」，不另開 `subscribe=<id>` |
| 取樣色條不查歷史 | 只用 `servers[].ping` / `loss` 視窗，WS 帶 ping 時在記憶體追加；`show_three_net_details !== true` 時首頁不顯示延遲區，視窗為空時不畫色條 |
| 歷史只走 history/all | 進入主機頁查一次預設 0.167，之後僅使用者切換範圍才請求；每台每個範圍 5 分鐘記憶體快取，10 分鐘範圍由 WS 資料接續；ping / loss 取自同一份資料 |
| visibilitychange | 隱藏時關 WS，顯示時補一次 `/api/servers` 再重連 |
| 節流 | 訊息先進記憶體，每秒最多合併渲染一次；數字 tabular-nums，更新只改文字與寬度 |
| ping / loss 三態 | `false` 不顯示（表格中以「–」佔位）、`null` 顯示「逾時」（色條為紅格、歷史圖留紅色刻度、圖例保留）、`0` 正常顯示 |
| 增量合併 | 只覆寫有值的欄位，缺少的欄位保留舊值 |
| 管理入口 | 只連到 `/admin#/admin`，無登入頁；401 清 JWT 並導向後台，不 reload |
| 產物 | `theme/` 只有 `index.html` 與 `assets/`；地圖資料內嵌在 `assets/map.js`，無額外資源檔 |
| 標題 / 背景 / 外觀 | 標題、背景圖、`preferred_theme` 來自後台；介面語言固定 zh-TW，不跟 `default_language` |
| Turnstile / 私有站 | 依 `turnstile_enabled`、`is_public`、`authorization` 驅動；私有站未授權時導向後台；驗證憑證存 localStorage 並以 `X-Turnstile-Verified` 重用；403 不自動重整，改顯示手動重新整理 |
| 重連 / 逾時 | 指數退避（1s 起，上限 30s，最多 10 次）；`frontend_ws_timeout_minutes` 到時中斷並詢問，按「繼續」才建立新連線並重新計時 |
| Powered by | 頁尾連結 `Powered by CF Server Monitor`，title 帶版本 |

不適用：GitHub Actions / Pages 建置（無建置步驟）。公開 / 私有 × Turnstile 的四種組合、Worker 實際注入的背景圖、跨網域多個 `apiBase` 需在實際站台上實測。
