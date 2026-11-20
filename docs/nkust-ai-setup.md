# 高科大 AI 設定

寫作使用 `server/.env`，口說使用 `speaking/.env`。兩個檔案皆已加入以下欄位：

```dotenv
NKUST_AI_API_KEY="填入高科大核發的 API key"
NKUST_AI_BASE_URL="https://www.iai.nkust.edu.tw/aihub/v1"
NKUST_AI_MODEL="填入高科大帳號可用的模型 ID"
```

保留原有 `OPENAI_API_KEY`。高科大金鑰有值時，優先使用高科大，呼叫失敗則使用原本 OpenAI 金鑰及模型。高科大金鑰空白時保留既有行為。

寫作的 OpenAI 備援模型由 `AI_MODEL` 設定；口說由 `OPENAI_MODEL` 設定。`NKUST_AI_MODEL` 空白時沿用各平台的 OpenAI 模型，請確認該模型在高科大帳號可用。

口說另有 `NKUST_TRANSCRIPTION_MODEL` 可指定語音轉錄模型，空白時沿用 `OPENAI_TRANSCRIPTION_MODEL`，再預設 `whisper-1`。若高科大不支援語音轉錄端點，會使用 OpenAI 備援。

修改後重啟寫作與口說後端。金鑰只放後端環境檔，不要填入前端 `VITE_` 變數或提交版本控制。

目前依 OpenAI 相容的 chat completions、JSON 結構化輸出及音訊轉錄介面串接。未填入有效金鑰前，無法確認高科大實際支援的模型與功能。
