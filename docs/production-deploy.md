# 正式站部署手冊

適用於 `https://aienglishwise.tw`。內容整理自 Codex 截至 2026-12-18 的部署紀錄（session、`.secrets/` 的 log、本機 gcloud 紀錄）。整理時沒有連線正式環境核對，VM 路徑、容器名稱和修訂版請在動手前先用「查目前版本」一節確認。

沒有 CI/CD，全部手動。未經 Albert 明確要求不得部署。

## 架構

| 項目 | 值 |
| --- | --- |
| GCP 專案 | `aienglishwise-prod-tw` |
| 區域 | `asia-east1` |
| VM | `aew-host`，`asia-east1-b` |
| 映像儲存庫 | `asia-east1-docker.pkg.dev/aienglishwise-prod-tw/aienglishwise/runtime` |
| 發布分支 | `codex/aienglishwise-migration` |

入口是 VM 上的 Caddy，它提供靜態前端，並把 API 分流到 Cloud Run 和 VM 上的容器。

| Cloud Run 服務 | 工作目錄 | 啟動程式 |
| --- | --- | --- |
| `aew-writing` | `/app/server` | `node dist/src/main.js` |
| `aew-speaking` | `/app/speaking/apps/api` | `node dist/main.js` |
| `aew-accounts` | `/app/speaking/apps/accounts` | `node dist/main.js` |

三個服務都是私有的，由 VM 的 `aew-identity` 身分代理（`127.0.0.1:9091`）取得憑證後呼叫。

| VM Compose 服務 | 容器 | 用途 |
| --- | --- | --- |
| `writing-api` | `aew_writing-api_1` | 寫作背景批改、上傳、部分 API（3000） |
| `speaking-api` | `aew_speaking-api_1` | 口說背景工作、部分 API（3002） |
| `writing-dashboard-api` | `aew_writing-dashboard-api_1` | 寫作儀表板（3100） |
| `speaking-dashboard-api` | `aew_speaking-dashboard-api_1` | 口說儀表板（3102） |
| `accounts-sync` | `aew_accounts-sync_1` | 名冊同步，只能跑一份 |
| `postgres`、`redis`、`minio` | `aew_postgres_1` 等 | 三個資料庫、快取、口說音檔 |

部分 API 路由和背景工作走 VM 容器。改 API 時 Cloud Run 和 VM 容器都要更新，只更新一邊會新舊版並存。

| VM 路徑 | 用途 |
| --- | --- |
| `/home/deploy/aew` | Compose 目錄，版本寫在 `docker-compose.override.yml` |
| `/home/deploy/aew/pg`、`uploads`、`audio` | PostgreSQL 資料、寫作上傳檔、MinIO 資料 |
| `/srv/aew-362b76c` | 靜態前端根目錄（寫作在根目錄，口說在 `speaking/`） |
| `/etc/caddy/Caddyfile` | 路由 |
| `/usr/local/lib/aew-identity.py` | 身分代理 |
| `/var/backups` | 備份 |

## 事前準備

本機 gcloud 預設專案不是正式專案，每個指令都要帶 `--project` 和 `--region`。

```powershell
$Project = "aienglishwise-prod-tw"
$Region = "asia-east1"
$Repo = "asia-east1-docker.pkg.dev/$Project/aienglishwise/runtime"
gcloud auth list --filter=status:ACTIVE --format="value(account)"
git status --short --branch
```

部署帳號需要能推映像、更新 Cloud Run、開 IAP 通道、建磁碟快照，另外要有 VM 上 `deploy` 使用者的 SSH 金鑰（`.secrets/aew-gcp`，不提交 Git）。

### 連線 VM

先開 IAP 通道，保持執行。

```powershell
gcloud compute start-iap-tunnel aew-host 22 --local-host-port=127.0.0.1:24582 --zone=asia-east1-b --project=$Project --quiet
```

另一個終端 SSH，傳檔用 `scp` 加同一組選項（埠參數改 `-P`）。

```powershell
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=.secrets/aew-menu-hosts -i .secrets/aew-gcp -p 24582 deploy@127.0.0.1
```

VM 上用 `sudo -n` 提權。Compose 指令是 `docker-compose`，`docker compose` 子指令不可用。

## 查目前版本

```powershell
foreach ($svc in "aew-writing","aew-speaking","aew-accounts") {
  gcloud run services describe $svc --project=$Project --region=$Region --format="yaml(status.traffic,status.latestReadyRevisionName)"
}
```

VM 上：

```bash
sudo docker ps --format '{{.Names}} {{.Image}} {{.Status}}'
sudo grep -E 'root \*' /etc/caddy/Caddyfile
sudo systemctl is-active caddy aew-identity
```

前端可以單獨更新，要看 `index.html` 引用的 JS 檔名才知道版本。

截至 2026-12-18 23:20：

| 部分 | 版本 |
| --- | --- |
| 口說靜態前端 | `r7967c95`（commit `7967c95`） |
| 寫作靜態前端 | `r7967c95`（commit `7967c95`） |
| `aew-speaking`、VM 的 `speaking-api` 和 `speaking-dashboard-api` | `rce375ba` |
| `aew-accounts` | `rac12453`（commit `ac12453`），帳號資料庫已套用到 `20261218210000_default_password_login_name` |
| `aew-writing`、VM 的 `writing-api`、`writing-dashboard-api`、`accounts-sync` | `unified-1218a`（commit `362b76c`），這段期間它們的程式沒有變動 |

靜態前端根目錄的名稱仍是 `/srv/aew-362b76c`，內容已是新版。兩個前端上一版的進入頁留在 VM 的 `/home/deploy/rel-r7967c95-web/writing-previous.html` 和 `speaking-previous.html`。

## 備份

| 改動類型 | 最低備份 |
| --- | --- |
| 純前端 | 舊版 `index.html`，保留既有 assets |
| 純 API | 記下舊 Cloud Run 修訂版、舊 override 和映像，備份受影響的資料庫 |
| 有 migration 或跨平台切換 | 下列完整備份、隔離還原演練、磁碟快照，切換當下再備份一次 |

完整備份在 VM 上執行：

```bash
umask 077
cd /home/deploy/aew
B=/var/backups/aew-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -m 700 "$B"
for db in accounts writing speaking; do
  docker exec aew_postgres_1 pg_dump -U outwise -Fc "$db" > "$B/$db.dump"
  docker exec -i aew_postgres_1 pg_restore -l < "$B/$db.dump" >/dev/null
done
docker exec aew_postgres_1 pg_dumpall -U outwise --globals-only > "$B/globals.sql"
tar -cpf "$B/files.tar" uploads audio
cd "$B" && sha256sum *.dump *.tar *.sql > SHA256SUMS && sha256sum -c SHA256SUMS
```

另外備份 Compose 設定、環境檔、Caddyfile、身分代理和靜態前端。備份含角色和環境設定，要限制存取。

磁碟快照：

```powershell
gcloud compute snapshots create aew-pre-<用途>-<日期> --project=$Project --source-disk=aew-host --source-disk-zone=asia-east1-b --storage-location=asia-east1
```

截至 2026-12-18 沒有每日自動備份排程。

## 只改前端

不需要動 Cloud Run、映像或資料庫。

1. 本機 build 並打包，排除 source maps。

   ```powershell
   Set-Location client; $env:VITE_API_URL = ""; npm run build; Set-Location ..
   tar -czf .secrets/frontend.tgz --exclude='*.map' -C client/dist index.html assets
   ```

   ```powershell
   Set-Location speaking; pnpm --filter @speakingwise/web run build; Set-Location ..
   tar -czf .secrets/speaking-frontend.tgz --exclude='*.map' -C speaking/apps/web/dist index.html assets
   ```

2. 用 SCP 傳到 VM 並解開。
3. 從 Caddyfile 確認目前的網站根目錄，再替換。先放 assets，最後才換 `index.html`。以口說為例：

   ```bash
   WEB=/srv/aew-362b76c/speaking
   cp "$WEB/index.html" previous.html
   sudo cp -r assets/. "$WEB/assets/"
   sudo install -m644 index.html "$WEB/index.next"
   sudo mv "$WEB/index.next" "$WEB/index.html"
   ```

4. 驗收新版 `index.html` 引用的 JS、CSS 都回 200。

不要刪舊的雜湊 assets，已開著頁面的使用者還會載入。首頁 `home/` 等其他靜態檔有改也要一起傳。通常不必重啟 Caddy。回復方式是把 `previous.html` 放回去。

## 只改 API（沒有 migration）

| 改動 | Cloud Run | VM 容器 |
| --- | --- | --- |
| 寫作 API | `aew-writing` | `writing-api`、`writing-dashboard-api` |
| 口說 API | `aew-speaking` | `speaking-api`、`speaking-dashboard-api` |
| 帳號中心 | `aew-accounts` | 同步邏輯有改才更新 `accounts-sync` |
| 共用登入或跨平台協定 | 三個都更新 | 五個都更新 |

寫作 API、帳號中心（2026-12-18，`r5a7cf1a`、`rac12453`）和口說 API（2026-12-18，`rce375ba`）都有單獨發布的實際先例，步驟照下面走即可。

1. 本機跑對應的 build 和測試。
2. 建映像並記錄 log。標籤沒有固定格式，建議用 `r<短commit>`。

   ```powershell
   $Tag = "r<短commit>"
   $Image = "${Repo}:${Tag}"
   docker build --target runtime -f deploy/hpserver/Dockerfile -t $Image .
   ```

3. 推映像，用獨立的 Docker 設定目錄登入，結束後登出。

   ```powershell
   $DockerConfig = ".secrets/registry-<日期>"
   gcloud auth print-access-token --project=$Project | docker --config $DockerConfig login -u oauth2accesstoken --password-stdin https://asia-east1-docker.pkg.dev
   docker --config $DockerConfig push $Image
   docker --config $DockerConfig logout asia-east1-docker.pkg.dev
   ```

4. 之後一律用推送結果的 digest：`$PinnedImage = "${Repo}@sha256:<完整摘要>"`。
5. 建立 0% 流量的候選修訂版。

   ```powershell
   gcloud run services update aew-writing --project=$Project --region=$Region --image=$PinnedImage --revision-suffix=r<短commit> --no-traffic
   ```

6. VM 拉取同一個 digest 並標記，改 `docker-compose.override.yml` 的映像（先留一份舊檔），逐一重啟對應容器。

   ```bash
   docker pull "$PINNED_IMAGE"
   docker tag "$PINNED_IMAGE" aew-api:r<短commit>
   cd /home/deploy/aew
   docker-compose up -d --no-deps writing-dashboard-api
   docker-compose up -d --no-deps writing-api
   ```

   VM 拉映像前要先登入儲存庫，用 VM 自己的服務帳戶。VM 上的 root 平常沒有登入，直接 `docker pull` 會被拒絕：

   ```bash
   DC=$(mktemp -d)
   gcloud auth print-access-token | docker --config "$DC" login -u oauth2accesstoken --password-stdin https://asia-east1-docker.pkg.dev
   docker --config "$DC" pull "$PINNED_IMAGE"
   docker --config "$DC" logout asia-east1-docker.pkg.dev; rm -rf "$DC"
   ```

7. VM 容器健康後，把 Cloud Run 流量切到新版。

   ```powershell
   gcloud run services update-traffic aew-writing --project=$Project --region=$Region --to-revisions=aew-writing-r<短commit>=100
   ```

8. 驗收。

重啟背景工作容器前確認沒有處理中的批改或錄音。若前端也有改，映像推完後照「只改前端」發布靜態檔，或從映像取出 `/app/client/dist` 和 `/app/speaking/apps/web/dist`。

過去也用過增量映像：以目前正式版的 digest 為基底，只覆蓋改過的編譯後 JS。只適合依賴、Prisma schema、共用套件都沒變的情況，而且動手前要重新確認正式版 digest。

## 有 migration 或跨平台切換

以 2026-12-18 統一登入切換為範本，細節見 [unified-accounts-production.md](unified-accounts-production.md)。

1. 完整備份、磁碟快照，在無外網的副本上實際還原。
2. 建映像、推映像，建立 0% 流量的候選修訂版（可加 `--tag` 取得測試網址）。
3. 在副本上演練 migration，再對正式庫執行。每次只給該庫的連線，寫作要注意 `DIRECT_URL` 優先。

   ```bash
   docker run --rm --network "$net" -e DATABASE_URL -w "$folder" "$image" ./node_modules/.bin/prisma migrate deploy
   ```

4. 確認沒有進行中的考試、作答或錄音，Caddy 切維護頁，再備份一次。
5. 更新 VM 容器、身分代理和 Caddy。Caddy 設定先驗證再套用。

   ```bash
   caddy validate --adapter caddyfile --config Caddyfile.new
   sudo install -m 644 Caddyfile.new /etc/caddy/Caddyfile
   sudo caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
   ```

6. 從本機入口驗收通過後開放，Cloud Run 流量切 100%，移除測試標籤。
7. 部署後再備份一次。

切換步驟寫成腳本，用 `systemd-run --wait` 執行，SSH 斷線才不會中斷。上次維護時間約 37 秒。

正式環境不可執行本機 reset、seed、`prisma db push`，也不可重建既有資料表。

## 驗收

```bash
curl -fsS https://aienglishwise.tw/accounts/api/health
curl -fsS https://aienglishwise.tw/api/announcements/active
```

| 檢查 | 預期 |
| --- | --- |
| `/`、`/home/home.js`、`/student/exams`、`/speaking/login` | 200 |
| 未登入的 `/accounts/api/me`、`/api/auth/session`、`/speaking/api/users/me` | 401 |
| 外部呼叫兩平台 internal API | 404 |
| 登入、登入後兩份成果報告 | 200 |
| refresh 輪換後重用舊憑證 | 401 |

再用瀏覽器走一次：首頁進寫作教師頁、跨平台進口說教師頁、開名冊管理、登出，確認沒有 console 錯誤。

## 回復

Cloud Run 把流量切回部署前記下的修訂版。

```powershell
gcloud run services update-traffic aew-writing --project=$Project --region=$Region --to-revisions=<舊修訂版>=100
```

VM 還原舊的 `docker-compose.override.yml`，重啟對應容器；Caddy 或身分代理有改就還原舊檔後 `caddy reload`、`systemctl restart aew-identity`。

資料庫不要直接還原舊 dump。新增的資料表和可空欄位可以留著。開放後若已有新帳號、密碼、作答或音檔，先保存並對帳再決定。
