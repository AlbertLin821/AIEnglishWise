# OutWise AI 十題型與執行規則

依使用者 2026-11-19／20 確認，保留原十個代碼，RESPOND_QUESTIONS 不刪除；Extended talk 就是動態討論。未另指定的時間沿用既有題目，以下為新增題目的預設，不會回寫舊卷。

| 代碼 | 英文名稱／中文 | 素材與子題 | 預設準備／作答 | CAFP 策略 |
|---|---|---|---|---|
| READ_ALOUD | Read a Text Aloud／朗讀 | 英文文本；示範音檔選填 | 45／45 秒 | 對照原文的忠實度、錯漏與文字連續性；不要求自創論點 |
| DESCRIBE_PICTURE | Describe a Picture／圖片描述 | 實際圖片上傳、替代文字；教師 Ground Truth | 45／30 秒 | 依 Ground Truth 判讀描述與關係；沒有圖像事實依據時不虛構正誤 |
| RESPOND_QUESTIONS | Respond to Questions／回答問題 | 可變子題；保留現有原題與歷史 | 0／15 秒；子題自身設定優先 | 回答當前子題、相關細節、時態與局部連貫，不硬要求長篇 |
| RESPOND_USING_INFORMATION | Respond Using Information／依據資料回答 | 可上傳圖表或建表，教師 Fact Sheet，子題 | 讀表 45 秒、緩衝 3 秒；作答預設 15 秒 | 擷取正確資料、數字與必要連接；不編造來源事實 |
| EXPRESS_OPINION | Express an Opinion／表達意見 | 題目與教師參考論點 | 45／60 秒 | 立場、理由、例子與邏輯，不按立場是否相同給分 |
| LISTEN_AND_REPEAT | Listen and Repeat／聽後複誦 | 每句實際音檔與受保護標準句；不公布標準答案 | 0／12 秒；現有句子各自設定優先 | 實際錯漏字與語序，修改不改寫標準句；文字不能證明發音／重音 |
| TAKE_INTERVIEW | Take an Interview／情境口說 | 情境文字或音檔，可變題數，不限四題 | 0／45 秒 | 情境與當前問題的適切性、補充、語域及連貫 |
| IELTS_PART_1 | Short responses／簡短回答 | 熟悉主題子題 | 每題 30 秒 | 精簡直接回答與適度細節，不推定官方 IELTS 級分 |
| IELTS_PART_2 | Extended responses／延伸回答 | 題卡、檢核點與筆記 | 60／60 秒 | 連接題卡重點、發展內容與語言範圍 |
| IELTS_PART_3 | Extended talk／動態討論 | 教師開場、學生實際錄音、STT、追問、TTS；教師策略與備用題不預先公開 | 學生合計 180 秒，每輪至多 60 秒 | 只評學生；考官問題供上下文，不作學生引文；評解釋、比較、回應追問 |

共同計時從 `taskUnits`／`phaseAt` 分開讀資料、聆聽、準備、作答與緩衝。正式討論的考官由回合流程控制，沒有另一次固定兩題的自動播放。學生回合沉默照計，STT／模型等待與考官播放排除於 180 秒；伺服器另有整場安全期限，討論不受原本十分鐘等待餘裕截斷。練習可重播，正式測驗不提供重播。前 24 個追問可走 AI，其後保留學生剩餘時間，改用明確標示的教師／系統備用題，避免無限模型請求。

CAFP 維持 `cafp-v1` 四維等權，1–5 分、0.5 級距，中點向上捨入；十型策略另標 `outwise-ten-types-v1`，新 Prompt 為 `speaking-cafp-v3`。歷史 rubric、原分數與 Prompt 不重解讀。CEFR 教學估計換算停用，寫作保留自己的 rubric。空白、過短、無有效答案不造分數。可得的逐字時間戳只形成 STT 時間參考，發音／重音／語調仍標未量測。

## 發布與 AI 設定

Writing 發布建立不可變 `ExamPublicationVersion`，開始場次時再凍結該版題目、素材、教材、時間、AI 設定與回饋語言；Speaking 的 `ExamPublication.snapshot` 與 session item 保留同樣的當時資料。既有沒有發布版本的舊場次沿用原行為，不偽造過去快照。修改目前題庫不改寫已開始 run。

學校／資料夾只供整理；教師只管理自己活動班級的私有題庫，Writing 同一卷跨多班時必須有全部班級管理權才可修改。管理員複製須選目標，保留來源、不帶學生資料或原班級權限；Speaking 複製素材為獨立物件，程序中斷有暫存清單及租約恢復。

練習每份錄音作答的建議／評分額度分開，預設 3／1（可設 0–20，評分含首次）；錄音額度仍預設每題練習 3／同場測驗 1。AI 失敗不扣 AI 額度，不改錄音計次。新設定只影響之後開始或重新發布的作答。正式測驗整卷交卷後只評一次。額外 AI 結果與教師人工覆核追加保存，原 AI 分數及模型版本保留。

教師指定回饋語言優先；未指定才用學生偏好，UI 切語言不重設英文題目、草稿或計時。Writing 偏好在學生設定頁，Speaking 使用既有帳號偏好。學生範例為中文、解析選填，整卷交卷後開放，口說可附音檔。

## 刪除、歷程與備份

刪班只停用該班、停止未完測驗及活動錄音，保留學生帳號、其他班級與歷程。刪學生停用登入、撤銷工作階段與待處理重設，保留姓名／學號等歷史識別供原授權教師與管理員查詢。同名或同學號重建使用新內部識別，不繼承舊歷程。

帳號、班級、考卷使用停用／封存；禁止以 API 物理刪除歷程。關鍵作答外鍵改為 RESTRICT，直接刪除有歷程的考卷、題目、作答、學生或錄音父項將被拒絕。沒有自動刪除或過期清理學生歷程／必要素材的排程；同樣不自動刪備份。撤銷他人權限由管理員管理，不以資料夾名稱授權。

`scripts/backup-outwise.ps1` 在兩個 API 停止時，協調保存兩庫與 Writing uploads／Speaking MinIO data，逐檔 SHA256。環境金鑰檔不包含，但備份含私人學習紀錄與儲存內部中繼資料，限本機 `.secrets/backups`，不得放進 UI 離線包。`verify-outwise-backup.ps1` 僅還原至隨機新建 `outwise_restorecheck_*` 資料庫，不覆寫既有庫或正式儲存。還原驗證結果另存 manifest 旁，不能把備份存在當成還原通過。

## 寫作修改分析的限制與來源

分析獨立於評分，保存兩稿、段落配對、Embedding 模型、分類模型、Prompt、原文引句、信心與依據；0.85／0.75 不作固定判定門檻。配對採明示的貪婪一對一餘弦策略，可能誤配，介面同時顯示兩稿供人工核對。模型信心未校準，不宣稱官方標準、認證、效度或學習因果。

已核對的原始研究 [Conijn 等的 revision tagset](https://journals.sagepub.com/doi/full/10.1177/07410883211052104) 討論產品與過程的多面向標記；本系統三分類是教學分析設定，不宣稱等同該研究完整標記法，也不由兩份成品推論實際修改意圖或認知過程。沒有人工標註樣本，不能宣稱分類準確率或研究效度已通過。

Embedding 串接依 [Gemini Embeddings 官方介面](https://aistudio.google.com/api-reference/embeddings) 與 [OpenAI embeddings 官方介面](https://developers.openai.com/api/reference/resources/embeddings/methods/create)。未設外部金鑰時回報 unavailable，保留原稿與原請求重試；不回傳合成分析。正式 AI／STT／TTS／SMTP 與實體麥克風品質，仍需外部設定及真實驗收。

本檔是實作規則，最終測試與視覺結果另記；不以編譯成功視為全部驗收。
