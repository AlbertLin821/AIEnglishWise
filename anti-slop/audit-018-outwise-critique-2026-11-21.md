# OutWise AI antislop AFTER 檢查

2026-11-21。使用者選擇 AFTER，要求只列問題與優先順序，不修改程式。完整33項 critique 見 `_codex_artifacts/critique-20261121/outwise-critique.md`；此檔只索引 antislop 規則直接對應的缺口，不把UX建議硬套成視覺違規。

## 已識別的規則缺口

| 編號 | 規則／層級 | 對應 critique | 一行依據 |
| --- | --- | --- | --- |
| 1 | R-27 UI States／HIGH | 04、23 | Writing題目讀取失敗沒有可區分的error/retry；部分載入與結果缺可感知狀態。 |
| 2 | R-26 Interactive Elements、R-32 Keyboard Accessibility／HIGH | 05 | 多個管理overlay僅有dialog標記，未見Escape與完整焦點行為。 |
| 3 | R-32 Keyboard Accessibility／HIGH | 22 | 密碼重設、忘記密碼及公告表單部分label未關聯控制項。 |
| 4 | R-03 Mobile Responsiveness、C-4 Resilience／HIGH | 12 | 390px題目表格將內容及操作分在水平視野外；已實看，並非聲稱頁面完全無法捲動。 |
| 5 | R-32 Keyboard Accessibility／HIGH | 25、26、29 | 欄寬僅pointer操作、portal menu缺焦點模型、tab角色缺完整對應互動。 |
| 6 | R-25 Color Contrast／HIGH | 28 | 非停用pendingReason小字#b2bec3對白底1.90:1；已計算，不包含停用控制／裝飾。 |
| 7 | R-26 Interactive Elements、C-4 Resilience／HIGH | 24 | 多公告持續自動更新無暫停，點選圓點僅8px；公開首頁已有暫停，未列同一問題。 |
| 8 | R-27 UI States／HIGH | 10、27 | 空狀態缺必要前置步驟；偏好讀取失敗仍可將預設值儲存。 |

## 檢查交付狀態

- R-26／R-27／R-32：FAIL，以上來源缺口與實看結果需修復；依使用者指示不修改。
- R-25：FAIL，已找到非停用說明文字的計算缺口；未宣稱全站所有配色均已檢查。
- R-03：需改善，已觀察手機教師表格成本；沒有推論其餘頁面均溢出。
- R-35：部分覆蓋，正常登入與代表頁面／手機已實看；未驗證全部操作、錄音、AI與交卷，不能標全站PASS。
- 身分、色彩及視覺方向：沿用 PRODUCT.md／DESIGN.md，未將Writing與Speaking差異列為違規；未建立新視覺資產。
- 未確認假數據、假推薦語或假成效聲明；沒有因此宣稱全平台內容審核通過。

CLI detector共1個quality warning（layout-transition），與本檔HIGH級可用性規則不是同一分級。完整原始結果保存於critique報告同目錄；未重掃或更改忽略設定。
