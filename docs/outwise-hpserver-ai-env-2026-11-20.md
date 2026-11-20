# hpserver AI 服務設定同步

2026-11-20 已按使用者要求，從本機服務設定同步至 hpserver 的 `/home/mizu/outwise-ai/server/.env` 與 `/home/mizu/outwise-ai/speaking/.env`，兩檔權限 600。部署 Compose 採 `env_file` raw 模式，避免金鑰含 `$` 時被展開；環境變數內沒有金鑰輸出至對話或驗證報告。

本機 Writing 已有高科大 AI 與 OpenAI 金鑰，Speaking 原本留空，因此線上 Speaking 沿用這組 AI 金鑰與模型。`AI_MODEL` 同步為口說使用的 `OPENAI_MODEL`，保留本機口說明確設定的優先值。空白及明顯 placeholder 不視為有效金鑰。

| 服務 | 設定與結果 |
|---|---|
| 高科大文字模型 | `Furen-std`，固定短提示實際回應成功，HTTP 200 |
| 高科大語音辨識 | `Asr`，內建英文音檔實際轉寫成功，HTTP 200 |
| OpenAI 備援 | 金鑰授權成功，`gpt-6-luna` 可用模型檢查通過，HTTP 200 |
| 語音合成 | `gpt-4o-mini-tts`，固定短文字實際取得 WAV，HTTP 200 |
| SMTP | 本機沒有帳密，仍未啟用寄信 |

兩個 API 容器已重新建立並啟動，Nginx 已重新載入上游。Cloudflare 隧道未重啟，網址維持不變。逐欄確認實際容器載入值與準備的私有服務 `.env` 相同，部署 JWT 與資料庫設定保留，沒有更動帳號密碼或重跑 seed。

上述僅為設定與基本服務呼叫驗證，使用固定提示與預製音檔，沒有將學生作答送去測試，也不宣稱十題型評分品質、Gmail 收信或實體麥克風驗收已完成。

證據：`_codex_artifacts/hpserver-deploy/ai-services-verification.json`。實際呼叫工具：`deploy/hpserver/verify-ai.cjs`。金鑰只保存在忽略追蹤的私有檔案及伺服器設定中。
