# 高科大 AI 設定

寫作使用 `server/.env`，口說使用 `speaking/.env`。兩個檔案皆已加入以下欄位：

```dotenv
NKUST_AI_API_KEY="填入高科大核發的 API key"
NKUST_AI_BASE_URL="https://www.iai.nkust.edu.tw/aihub/v1"
NKUST_AI_MODEL="填入高科大帳號可用的模型 ID"
```

保留原有 `OPENAI_API_KEY`。高科大金鑰有值時，優先使用高科大，呼叫失敗則使用原本 OpenAI 金鑰及模型。高科大金鑰空白時保留既有行為。

寫作的 OpenAI 備援模型由 `AI_MODEL` 設定，口說由 `OPENAI_MODEL` 設定。請確認高科大帳號可用的模型 ID。

英文寫作練習卷與適性寫作出題共用圖片辨識設定。純文字出題使用 `NKUST_AI_MODEL`（預設 `Furen-std`）。照片、掃描 PDF 或含圖頁面使用 `server/.env` 的 `NKUST_VISION_MODEL`（預設 `Furen-omni`）。可以只提供一張圖片，不必另填關鍵字。練習卷的附圖選項只控制學生能否看到原圖，取消勾選後 AI 仍會讀圖，並把必要資訊寫入題幹。

出題指令依[歐洲理事會 CEFR 書面表達能力描述](https://rm.coe.int/CoERMPublicCommonSearchServices/DisplayDCTMContent?documentId=0900001680667a25#page=13)調整用字、句構、提示及作答要求。看圖造句固定寫一句，依等級練習不同表達能力。老師儲存前仍需確認題意及難度。

「照片句子寫作題」使用 `picture-sentence-v3`。模型提供兩個畫面線索、指定字和問題，B2 則分開提供兩個可比較的用途。網站先檢查欄位、詞彙和問句，再組成完整題幹及三則提示。勾選附圖時只以第一張為作答依據，未附圖時會把情境寫在題幹裡。建議字數可調整，並非 CEFR 評分標準。

| 程度 | 預覽時應看到的寫作要求 |
| --- | --- |
| A1 | 用熟悉的詞說出眼前一件事 |
| A2 | 用 and 或 but 連接兩個細節 |
| B1 | 用畫面細節說明可能的原因 |
| B2 | 比較兩種可能的用途，引用具體線索支持選擇 |
| C1 | 向評論者提出有根據的推論，並用另一種解讀限定主張 |
| C2 | 為持懷疑態度的雜誌編輯寫一句話，讓讀者從肯定語氣中察覺保留 |

Furen-omni 圖片出題要求直接輸出結構化資料，單次上限 8,192 個輸出 token。若收到 `finish_reason=length`，會捨棄不完整內容並提高第二次的上限。未通過程度檢查時，會要求修正。每次按下生成最多發出兩次請求，有設定備援時以備援作為第二次。額度不足、圖片無法辨識和服務忙碌不會向原服務自動重送。

| 錯誤碼 | 處理方式 |
| --- | --- |
| `DRAFT_QUOTA_EXCEEDED` | 請管理員確認 AI 服務額度 |
| `DRAFT_OUTPUT_TRUNCATED` | 生成到達輸出上限，重新生成或縮短補充文字 |
| `DRAFT_IMAGES`、`DRAFT_IMAGE_UNAVAILABLE` | 檢查圖片格式、大小和清晰度 |
| `DRAFT_LEVEL_MISMATCH` | 調整素材或重新生成，原草稿會保留 |
| `DRAFT_BUSY`、`DRAFT_RATE_LIMIT`、`DRAFT_TIMEOUT` | 等待後重試 |

在專案根目錄執行 `node scripts/verify-practice-images.cjs`，可用本機 Chrome 和模擬回應檢查上傳、預覽、儲存、取消與錯誤提示，不會使用 AI 額度。

口說另有 `NKUST_TRANSCRIPTION_MODEL` 可指定語音轉錄模型，空白時沿用 `OPENAI_TRANSCRIPTION_MODEL`，再預設 `whisper-1`。若高科大不支援語音轉錄端點，會使用 OpenAI 備援。

修改後重啟寫作與口說後端。金鑰只放後端環境檔，不要填入前端 `VITE_` 變數或提交版本控制。

目前依 OpenAI 相容的 chat completions、JSON 結構化輸出及音訊轉錄介面串接。未填入有效金鑰前，無法確認高科大實際支援的模型與功能。
