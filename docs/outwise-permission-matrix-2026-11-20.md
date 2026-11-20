# OutWise AI 端點與權限矩陣

由 TypeScript 裝飾器產生，涵蓋三種帳號角色。這是程式入口盤點，不是執行測試通過聲明。`服務層判斷` 表示該端點在 service 驗證本人、班級或管理員權限，不能當成所有登入者均可操作。歷史資料沿用原班級授權；活動管理使用未刪除班級。學校／資料夾標籤不授權。

| 平台 | 方法與路由 | 宣告角色 | 驗證 | 資料範圍 | 程式位置 |
|---|---|---|---|---|---|
| Speaking | `POST /account-security/accounts` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:25 |
| Speaking | `POST /account-security/change-password` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:22 |
| Speaking | `POST /account-security/email-code` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:20 |
| Speaking | `GET /account-security/requests` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:23 |
| Speaking | `POST /account-security/requests/:id/resolve` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:24 |
| Speaking | `POST /account-security/reset-password` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:21 |
| Speaking | `POST /account-security/student-reset` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/account-security.controller.ts:19 |
| Speaking | `GET /attempt-ai/:id` | 服務層判斷 | JWT 必填 | 本人練習的額外 AI；教師／管理員只讀授權班級與追加覆核。原分數不可覆寫。 | speaking/apps/api/src/attempts/attempt-ai.module.ts:92 |
| Speaking | `POST /attempt-ai/:id` | 服務層判斷 | JWT 必填 | 本人練習的額外 AI；教師／管理員只讀授權班級與追加覆核。原分數不可覆寫。 | speaking/apps/api/src/attempts/attempt-ai.module.ts:93 |
| Speaking | `POST /attempt-ai/:id/reviews` | 服務層判斷 | JWT 必填 | 本人練習的額外 AI；教師／管理員只讀授權班級與追加覆核。原分數不可覆寫。 | speaking/apps/api/src/attempts/attempt-ai.module.ts:94 |
| Speaking | `GET /attempts` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/attempts/attempts.controller.ts:32 |
| Speaking | `POST /attempts` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/attempts/attempts.controller.ts:40 |
| Speaking | `GET /attempts/:id` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/attempts/attempts.controller.ts:54 |
| Speaking | `GET /attempts/portfolio` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/attempts/attempts.controller.ts:51 |
| Speaking | `GET /attempts/statistics` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/attempts/attempts.controller.ts:48 |
| Speaking | `POST /auth/login` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/auth.controller.ts:32 |
| Speaking | `POST /auth/logout` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/auth.controller.ts:60 |
| Speaking | `POST /auth/refresh` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/auth.controller.ts:43 |
| Speaking | `POST /auth/register` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/auth/auth.controller.ts:22 |
| Speaking | `GET /discussions/:id` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:19 |
| Speaking | `POST /discussions/:id/next` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:21 |
| Speaking | `POST /discussions/:id/opening` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:20 |
| Speaking | `GET /discussions/attempts/:id` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:18 |
| Speaking | `GET /discussions/rounds/:id/audio/:role` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:27 |
| Speaking | `POST /discussions/rounds/:id/backup` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:24 |
| Speaking | `POST /discussions/rounds/:id/play` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:26 |
| Speaking | `POST /discussions/rounds/:id/speech` | 服務層判斷 | JWT 必填 | 回合操作限本人有效錄音；歷史／音檔限本人、原班級教師或管理員；測驗不重播。 | speaking/apps/api/src/attempts/discussions.controller.ts:25 |
| Speaking | `GET /exams` | 服務層判斷 | 可匿名，資料依登入身分過濾 | 匿名只讀共用題庫；已登入另依自己的班級發布授權過濾。 | speaking/apps/api/src/exams/exams.controller.ts:14 |
| Speaking | `GET /exams/materials` | 服務層判斷 | 可匿名，資料依登入身分過濾 | 匿名只讀共用題庫；已登入另依自己的班級發布授權過濾。 | speaking/apps/api/src/exams/exams.controller.ts:19 |
| Speaking | `GET /exams/tasks/:taskId` | 服務層判斷 | 可匿名，資料依登入身分過濾 | 匿名只讀共用題庫；已登入另依自己的班級發布授權過濾。 | speaking/apps/api/src/exams/exams.controller.ts:24 |
| Speaking | `GET /health` | 服務層判斷 | 公開驗證／服務檢查 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/health/health.controller.ts:9 |
| Speaking | `GET /learning-materials/:id` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/learning-materials.module.ts:38 |
| Speaking | `PUT /learning-materials/:id` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/learning-materials.module.ts:42 |
| Speaking | `GET /learning-materials/:id/audio` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/learning-materials.module.ts:78 |
| Speaking | `POST /learning-materials/:id/audio` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/learning-materials.module.ts:53 |
| Speaking | `POST /recording-runs` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:18 |
| Speaking | `GET /recording-runs/:id` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:19 |
| Speaking | `POST /recording-runs/:id/events` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:20 |
| Speaking | `POST /recording-runs/:id/review` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:16 |
| Speaking | `GET /recording-runs/review` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:15 |
| Speaking | `PATCH /recording-runs/tasks/:id/limit` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:21 |
| Speaking | `GET /recording-runs/tasks/:id/quota` | 服務層判斷 | JWT 必填 | 本人授權、計次與冪等事件；額度設定限 ADMIN；中斷覆核限所屬教師／管理員。 | speaking/apps/api/src/attempts/recording-runs.controller.ts:17 |
| Speaking | `GET /recordings/:id` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/recordings/recordings.controller.ts:48 |
| Speaking | `GET /recordings/:id/audio` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/recordings/recordings.controller.ts:31 |
| Speaking | `POST /recordings/:id/retry` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/recordings/recordings.controller.ts:53 |
| Speaking | `POST /recordings/:id/score` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/recordings/recordings.controller.ts:55 |
| Speaking | `POST /recordings/attempts/:attemptId` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/recordings/recordings.controller.ts:37 |
| Speaking | `GET /sessions` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:13 |
| Speaking | `POST /sessions` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:14 |
| Speaking | `GET /sessions/:id` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:16 |
| Speaking | `POST /sessions/:id/advance` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:17 |
| Speaking | `POST /sessions/:id/submit` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:18 |
| Speaking | `GET /sessions/available` | 服務層判斷 | JWT 必填 | 本人資料；教師歷程查詢走指定班級授權端點；測驗整卷交卷後才評分。 | speaking/apps/api/src/exams/sessions.controller.ts:15 |
| Speaking | `DELETE /task-assets/:id` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/task-assets.module.ts:41 |
| Speaking | `GET /task-assets/:id` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/task-assets.module.ts:48 |
| Speaking | `GET /task-assets/exam/:examId` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/task-assets.module.ts:24 |
| Speaking | `POST /task-assets/exam/:examId` | 服務層判斷 | JWT 必填 | 私有題庫班級授權；學生範例／解析於提交後開放；舊場次依快照。 | speaking/apps/api/src/exams/task-assets.module.ts:28 |
| Speaking | `GET /teaching/classes` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:262 |
| Speaking | `POST /teaching/classes` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:263 |
| Speaking | `DELETE /teaching/classes/:id` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:265 |
| Speaking | `PATCH /teaching/classes/:id` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:264 |
| Speaking | `GET /teaching/classes/:id/attempts/:attemptId` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:270 |
| Speaking | `GET /teaching/classes/:id/attempts/:attemptId/recordings/:recordingId/audio` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:271 |
| Speaking | `GET /teaching/classes/:id/export` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:278 |
| Speaking | `GET /teaching/classes/:id/publications` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:269 |
| Speaking | `POST /teaching/classes/:id/publications` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:277 |
| Speaking | `GET /teaching/classes/:id/result-options` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:268 |
| Speaking | `GET /teaching/classes/:id/results` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:267 |
| Speaking | `DELETE /teaching/classes/:id/students/:studentId` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:266 |
| Speaking | `GET /teaching/exams` | 服務層判斷 | JWT 必填 | 教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。 | speaking/apps/api/src/users/teaching.module.ts:281 |
| Speaking | `POST /teaching/exams` | 服務層判斷 | JWT 必填 | 教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。 | speaking/apps/api/src/users/teaching.module.ts:282 |
| Speaking | `DELETE /teaching/exams/:id` | 服務層判斷 | JWT 必填 | 教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。 | speaking/apps/api/src/exams/bank-management.module.ts:111 |
| Speaking | `PATCH /teaching/exams/:id` | 服務層判斷 | JWT 必填 | 教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。 | speaking/apps/api/src/exams/bank-management.module.ts:110 |
| Speaking | `POST /teaching/exams/:id/copy` | 服務層判斷 | JWT 必填 | 教師只管理自己活動班級的私有題庫；共用題庫與跨目標複製限管理員。 | speaking/apps/api/src/exams/bank-management.module.ts:112 |
| Speaking | `PATCH /teaching/roles` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:279 |
| Speaking | `GET /teaching/tasks` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:280 |
| Speaking | `POST /teaching/tasks` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:283 |
| Speaking | `PATCH /teaching/tasks/:id` | 服務層判斷 | JWT 必填 | TEACHER／ADMIN；教師限自己的班級。建立班級、指派教師、調整角色限 ADMIN。 | speaking/apps/api/src/users/teaching.module.ts:284 |
| Speaking | `GET /users/me` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/users/users.controller.ts:15 |
| Speaking | `PATCH /users/me` | 服務層判斷 | JWT 必填 | 公開驗證或已登入本人設定；教師開通與帳號管理另於服務內驗證 ADMIN。 | speaking/apps/api/src/users/users.controller.ts:20 |
| Writing | `GET /` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:20 |
| Writing | `GET /api/announcements` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:37 |
| Writing | `POST /api/announcements` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:44 |
| Writing | `DELETE /api/announcements/:id` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:58 |
| Writing | `PUT /api/announcements/:id` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:51 |
| Writing | `GET /api/announcements/active` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:32 |
| Writing | `POST /api/auth/login` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:90 |
| Writing | `POST /api/auth/logout` | 服務層判斷 | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:83 |
| Writing | `POST /api/auth/request-reset` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:154 |
| Writing | `POST /api/auth/reset-password` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:159 |
| Writing | `POST /api/auth/student/change-password` | student | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:133 |
| Writing | `GET /api/auth/student/feedback-preference` | student | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:119 |
| Writing | `POST /api/auth/student/feedback-preference` | student | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:126 |
| Writing | `POST /api/auth/student/request-reset` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:114 |
| Writing | `GET /api/auth/student/reset-requests` | admin / teacher | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:140 |
| Writing | `POST /api/auth/student/reset-requests/:id/resolve` | admin / teacher | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:147 |
| Writing | `POST /api/auth/student/verify` | 服務層判斷 | 公開驗證／服務檢查 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/auth/auth.controller.ts:95 |
| Writing | `POST /api/cheat/:logId/terminate` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/cheat/cheat.controller.ts:69 |
| Writing | `POST /api/cheat/:logId/unlock` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/cheat/cheat.controller.ts:58 |
| Writing | `GET /api/cheat/alerts` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/cheat/cheat.controller.ts:34 |
| Writing | `POST /api/cheat/report` | student | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/cheat/cheat.controller.ts:15 |
| Writing | `GET /api/cheat/session/:sessionId` | teacher / admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/cheat/cheat.controller.ts:51 |
| Writing | `GET /api/classes` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:45 |
| Writing | `POST /api/classes` | admin | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:77 |
| Writing | `DELETE /api/classes/:id` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:95 |
| Writing | `GET /api/classes/:id` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:65 |
| Writing | `PUT /api/classes/:id` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:89 |
| Writing | `POST /api/classes/:id/clear-students` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:105 |
| Writing | `GET /api/classes/:id/stats` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:71 |
| Writing | `POST /api/classes/:id/teachers` | admin | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:115 |
| Writing | `DELETE /api/classes/:id/teachers/:teacherId` | admin | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:122 |
| Writing | `POST /api/classes/import` | admin | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:83 |
| Writing | `GET /api/classes/options` | admin / teacher | JWT 必填 | 活動班級授權；建立、指派老師限管理員。刪除保留歷程。 | server/src/classes/classes.controller.ts:59 |
| Writing | `GET /api/dashboard/stats` | teacher / admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/app.controller.ts:25 |
| Writing | `GET /api/exams` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:141 |
| Writing | `POST /api/exams` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:222 |
| Writing | `DELETE /api/exams/:id` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:236 |
| Writing | `GET /api/exams/:id` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:215 |
| Writing | `PUT /api/exams/:id` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:229 |
| Writing | `POST /api/exams/:id/copy` | admin | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:257 |
| Writing | `POST /api/exams/:id/practice/start` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:278 |
| Writing | `POST /api/exams/:id/publish` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:243 |
| Writing | `POST /api/exams/:id/runs` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:265 |
| Writing | `POST /api/exams/:id/start` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:271 |
| Writing | `POST /api/exams/:id/unpublish` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:250 |
| Writing | `GET /api/exams/options` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:158 |
| Writing | `GET /api/exams/results` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:172 |
| Writing | `GET /api/exams/results/:classId` | admin / teacher | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:196 |
| Writing | `POST /api/exams/sessions/:sessionId/answer` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:285 |
| Writing | `POST /api/exams/sessions/:sessionId/submit` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:311 |
| Writing | `POST /api/exams/sessions/:sessionId/telemetry` | student | JWT 必填 | 讀取限授權班級；寫入須授權全部班級；複製僅管理員指定目標；學生開始須本人有效班級。 | server/src/exams/exams.controller.ts:300 |
| Writing | `GET /api/question-materials/:id` | 服務層判斷 | JWT 必填 | 可讀考卷；學生教材須整卷交卷且為本人場次。 | server/src/questions/learning-material.controller.ts:22 |
| Writing | `PUT /api/question-materials/:id` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/learning-material.controller.ts:33 |
| Writing | `DELETE /api/questions/:id` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:129 |
| Writing | `PUT /api/questions/:id` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:123 |
| Writing | `GET /api/questions/exam/:examId` | admin / teacher | JWT 必填 | 可讀考卷；學生教材須整卷交卷且為本人場次。 | server/src/questions/questions.controller.ts:89 |
| Writing | `POST /api/questions/exam/:examId` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:95 |
| Writing | `POST /api/questions/exam/:examId/bulk` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:101 |
| Writing | `POST /api/questions/image` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:111 |
| Writing | `PUT /api/questions/reorder` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/questions/questions.controller.ts:117 |
| Writing | `PATCH /api/scoring/answers/:answerId` | admin | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/scoring/scoring.controller.ts:51 |
| Writing | `POST /api/scoring/exams/:examId/batch-essay-grade` | admin | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/scoring/scoring.controller.ts:36 |
| Writing | `GET /api/scoring/queue/overview` | admin | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/scoring/scoring.controller.ts:23 |
| Writing | `POST /api/scoring/session/:sessionId` | admin / teacher | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/scoring/scoring.controller.ts:29 |
| Writing | `GET /api/students` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:82 |
| Writing | `POST /api/students` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:198 |
| Writing | `DELETE /api/students/:id` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:212 |
| Writing | `GET /api/students/:id` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:177 |
| Writing | `PUT /api/students/:id` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:205 |
| Writing | `GET /api/students/:id/exams` | student | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:107 |
| Writing | `GET /api/students/:id/exams/:examId` | student | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:115 |
| Writing | `GET /api/students/:id/exams/:examId/history` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:140 |
| Writing | `GET /api/students/:id/exams/:examId/result` | student | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:127 |
| Writing | `POST /api/students/:id/exams/:examId/review-request` | student | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:152 |
| Writing | `POST /api/students/:id/exams/:examId/review-resolve` | admin / teacher | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:165 |
| Writing | `GET /api/students/:id/portfolio` | admin / teacher / student | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:74 |
| Writing | `POST /api/students/import` | admin | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:184 |
| Writing | `POST /api/students/import/cancel` | admin | JWT 必填 | 本人或所屬班級教師；場次 classId 隔離，歸屬不明舊資料不推定跨班授權。 | server/src/students/students.controller.ts:191 |
| Writing | `GET /api/teachers` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:108 |
| Writing | `POST /api/teachers` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:114 |
| Writing | `DELETE /api/teachers/:id` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:166 |
| Writing | `PATCH /api/teachers/:id/password` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:136 |
| Writing | `PATCH /api/teachers/:id/role` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:146 |
| Writing | `POST /api/teachers/import` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:120 |
| Writing | `POST /api/teachers/invite` | admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:160 |
| Writing | `GET /api/teachers/me` | teacher / admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:102 |
| Writing | `PATCH /api/teachers/me/password` | teacher / admin | JWT 必填 | 依列出的角色 guard 與各服務的身分／驗證碼／管理員檢查。 | server/src/teachers/teachers.controller.ts:126 |
| Writing | `GET /api/uploads/questions/:fileName` | 服務層判斷 | JWT 必填 | 登入身分；目前可讀考卷或自己的／原授權班級之歷史快照。私人 no-store。 | server/src/questions/question-image.controller.ts:12 |
| Writing | `GET /api/writing/exams/:examId/metrics/export` | admin / teacher | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/writing/writing-practice.controller.ts:124 |
| Writing | `GET /api/writing/exams/:examId/raw-log/export` | admin / teacher | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/writing/writing-practice.controller.ts:156 |
| Writing | `POST /api/writing/sessions/:sessionId/ai-usage/:usageLogId/adopt` | student | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/writing/writing-practice.controller.ts:59 |
| Writing | `POST /api/writing/sessions/:sessionId/questions/:questionId/ai-revision` | student | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/writing/writing-practice.controller.ts:30 |
| Writing | `GET /api/writing/sessions/:sessionId/questions/:questionId/ai-revisions` | student | JWT 必填 | 可讀考卷；學生教材須整卷交卷且為本人場次。 | server/src/writing/writing-practice.controller.ts:48 |
| Writing | `POST /api/writing/sessions/:sessionId/questions/:questionId/ai-score` | student | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/writing/writing-practice.controller.ts:74 |
| Writing | `GET /api/writing/sessions/:sessionId/questions/:questionId/analysis` | admin / teacher | JWT 必填 | 可讀考卷；學生教材須整卷交卷且為本人場次。 | server/src/writing/revision-analysis.controller.ts:15 |
| Writing | `POST /api/writing/sessions/:sessionId/questions/:questionId/analysis` | admin / teacher | JWT 必填 | 教師須能管理試卷的所有所屬班級；學生無修改權。 | server/src/writing/revision-analysis.controller.ts:17 |
| Writing | `GET /api/writing/sessions/:sessionId/questions/:questionId/versions` | admin / teacher | JWT 必填 | 可讀考卷；學生教材須整卷交卷且為本人場次。 | server/src/writing/writing-practice.controller.ts:22 |
| Writing | `GET /api/writing/students/:studentId/exams/:examId/metrics` | admin / teacher | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/writing/writing-practice.controller.ts:91 |
| Writing | `GET /api/writing/students/:studentId/exams/:examId/metrics/export` | admin / teacher | JWT 必填 | 作答場次 classId、本人學生或所屬教師；AI 設定及版本凍結。修改分析限教師／管理員。 | server/src/writing/writing-practice.controller.ts:102 |
