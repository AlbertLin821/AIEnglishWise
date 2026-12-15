# 介面控制項原始碼索引

搭配[畫面清單](ui-map-2026-12-14.md)查閱。依 TSX 檔案與行號排列，含共用元件、條件分支及可能未掛載的元件。動態清單只列模板，翻譯鍵保留原文，長式子節錄。空白表示未直接指定，仍可能受權限或外層控制。靜態首頁另見主清單。

## [client/src/App.tsx](../client/src/App.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|100|Link|返回首頁 / Home|"/"||

## [client/src/components/ActionMenu.tsx](../client/src/components/ActionMenu.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|60|button|{label}|{() =&gt; { focusLast.current = false; setOpen((current) =&gt; !current); }}||
|75|div|{label}|{() =&gt; { triggerRef.current?.focus(); setOpen(false); }}||

## [client/src/components/ChoiceQuestionOptions.tsx](../client/src/components/ChoiceQuestionOptions.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|32|input|{groupName}|{() =&gt; onSelect(label)}|{disabled}|

## [client/src/components/ConfirmProvider.tsx](../client/src/components/ConfirmProvider.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|99|Button|Button|{() =&gt; close(false)}||
|100|Button|"button"|{() =&gt; close(true)}||
|108|Button|Button|{() =&gt; close(false)}||

## [client/src/components/ExamAdvice.tsx](../client/src/components/ExamAdvice.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|43|button|{en ? 'Get AI advice' : '取得 AI 建議'}{state && `(${state.used}/${state.limit})`}|{() =&gt; void request()}|{busy &#124;&#124; !answer.trim() &#124;&#124; !state &#124;&#124; state.used &gt;= state.limit}|

## [client/src/components/ExamQuestionNavButtons.tsx](../client/src/components/ExamQuestionNavButtons.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|33|button|{previousLabel}|{onPrevious}|{previousDisabled}|
|43|button|{nextContent ?? nextLabel}{showNextArrow && nextContent == null ? ( &lt;ChevronRight size={18}…|{onNext}|{nextDisabled}|

## [client/src/components/Header.tsx](../client/src/components/Header.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|52|button|{menuLabel}|{toggleSidebar}||
|65|button|Writing|"button"||
|68|Link|{`${PLATFORM_NAME} · Writing`}|"/"||
|79|Link|{navI18n ? tHeader('header.home') : '首頁'}|"/"||
|81|Link|{tStudent('login.changePassword')}|"/student/change-password"||
|82|Link|{studentLocale === 'en' ? 'Feedback language' : '回饋語言'}|"/student/preferences"||
|85|Link|{studentSurface ? (navI18n ? 'Switch to staff area' : '切換到教職員區') : (navI18n ? tHeader('header.teacherP…|"/teacher/dashboard"||
|86|button|{navI18n ? tHeader('header.logout') : '登出'}|{handleLogout}||
|90|Link|{navI18n ? tHeader('header.teacherLogin') : '管理登入'}|"/teacher/login"||

## [client/src/components/Layout.tsx](../client/src/components/Layout.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|39|a|{locale === 'en' ? 'Skip to main content' : '跳至主要內容'}|{fluid && pathname.startsWith('/teacher/') ? '#teacher-main' : '#main-content'}||

## [client/src/components/PasswordInput.tsx](../client/src/components/PasswordInput.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|13|input|{visible ? 'text' : 'password'}|{visible ? 'text' : 'password'}||
|14|button|{locale === 'en' ? (visible ? 'Hide password' : 'Show password') : (visible ? '隱藏密碼' : '顯示密碼')}|{() =&gt; setVisible((value) =&gt; !value)}||

## [client/src/components/QuestionImageUploadField.tsx](../client/src/components/QuestionImageUploadField.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|34|input|"file"|{onUpload}|{uploading}|
|44|button|{en ? 'Upload image' : '上傳圖片'}|{() =&gt; inputRef.current?.click()}|{uploading}|
|58|input|{en ? 'Optional description' : '可留白'}|{(e) =&gt; onAltChange(e.target.value)}||
|68|button|{en ? 'Remove image' : '移除圖片'}|{onRemove}||

## [client/src/components/QuestionLearningMaterial.tsx](../client/src/components/QuestionLearningMaterial.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|33|textarea|textarea|{e =&gt; setValue({ ...value, exampleZh: e.target.value })}||
|36|textarea|textarea|{e =&gt; setValue({ ...value, explanations: value.explanations.map((r, j) =&gt; i === j ? { ...r, sentence: …||
|37|textarea|textarea|{e =&gt; setValue({ ...value, explanations: value.explanations.map((r, j) =&gt; i === j ? { ...r, explanatio…||
|38|button|{text.remove}|{() =&gt; setValue({ ...value, explanations: value.explanations.filter((_, j) =&gt; i !== j) })}||
|40|button|{text.add}|{() =&gt; setValue({ ...value, explanations: [...value.explanations, { sentence: '', explanation: '' }] })}|{value.explanations.length &gt;= 100}|
|40|button|{text.save}|{() =&gt; void save()}||
|48|button|{text.reload}|{() =&gt; void load()}|{loading &#124;&#124; busy}|

## [client/src/components/QuestionStudentPreviewModal.tsx](../client/src/components/QuestionStudentPreviewModal.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|74|div|{copy.title}|{onClose}||
|81|div|div|{(event) =&gt; event.stopPropagation()}||
|90|button|{copy.close}|{onClose}||

## [client/src/components/RichQuestionEditor.tsx](../client/src/components/RichQuestionEditor.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|93|button|{title}|{onClick}||
|220|ToolbarButton|"Paragraph"|{() =&gt; editor.chain().focus().setParagraph().run()}||
|223|ToolbarButton|"Heading 2"|{() =&gt; editor.chain().focus().toggleHeading({ level: 2 }).run()}||
|226|ToolbarButton|"Heading 3"|{() =&gt; editor.chain().focus().toggleHeading({ level: 3 }).run()}||
|229|ToolbarButton|"Bold"|{() =&gt; editor.chain().focus().toggleBold().run()}||
|232|ToolbarButton|"Italic"|{() =&gt; editor.chain().focus().toggleItalic().run()}||
|235|ToolbarButton|"Underline"|{() =&gt; editor.chain().focus().toggleUnderline().run()}||
|238|ToolbarButton|"Bullet list"|{() =&gt; editor.chain().focus().toggleBulletList().run()}||
|241|ToolbarButton|"Ordered list"|{() =&gt; editor.chain().focus().toggleOrderedList().run()}||
|244|ToolbarButton|"Link"|{() =&gt; { const current = editor.getAttributes('link').href &#124;&#124; ''; const href…||
|260|ToolbarButton|"Insert image"|{() =&gt; fileInputRef.current?.click()}||
|266|ToolbarButton|{preset.title}|{() =&gt; setImageToken('width', preset.token)}||
|276|ToolbarButton|{title}|{() =&gt; setImageToken('align', token)}||
|287|ToolbarButton|"Undo"|{() =&gt; editor.chain().focus().undo().run()}||
|290|ToolbarButton|"Redo"|{() =&gt; editor.chain().focus().redo().run()}||
|294|input|"file"|{handleInsertImage}||

## [client/src/components/RunClassChoice.tsx](../client/src/components/RunClassChoice.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|8|select|{classes.map(row =&gt; &lt;option key={row.id} value={row.id}&gt;{row.name}&lt;/option&gt;)}|{event =&gt; onChange(Number(event.target.value))}||

## [client/src/components/SearchMultiSelect.tsx](../client/src/components/SearchMultiSelect.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|81|button|{label}|{() =&gt; setOpen(!open)}||
|95|input|{copy.search}|{e =&gt; setQuery(e.target.value)}||
|96|button|{copy.all}|{() =&gt; onChange([...new Set([...selected, ...visible.map(o =&gt; o.id)])])}|{!visible.length}|
|97|button|{copy.clear}|{() =&gt; onChange([])}|{!selected.length}|
|100|div|{option.label}|{event =&gt; { event.currentTarget.focus(); toggle(option.id); }}||

## [client/src/components/StartupBoundary.tsx](../client/src/components/StartupBoundary.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|16|button|重新載入 / Reload|{() =&gt; window.location.reload()}||

## [client/src/components/StudentLanguageSwitch.tsx](../client/src/components/StudentLanguageSwitch.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|22|button|繁中|{() =&gt; select('zh-TW')}||
|30|button|English|{() =&gt; select('en')}||

## [client/src/components/TeacherLanguageSwitch.tsx](../client/src/components/TeacherLanguageSwitch.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|9|select|{locale === 'en' ? 'Interface language' : '介面語言'}|{event =&gt; setLocale(event.target.value as TeacherLocale)}||

## [client/src/components/ToastProvider.tsx](../client/src/components/ToastProvider.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|50|button|"關閉通知"|{() =&gt; dismiss(toast.id)}||

## [client/src/components/WritingAiSettingsFields.tsx](../client/src/components/WritingAiSettingsFields.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|33|button|"顯示說明"|{e =&gt; { e.currentTarget.focus({ preventScroll: true }); setOpen(true); }}||
|54|select|select|{(event) =&gt; onChange(event.target.value === 'student' ? { ...value, feedbackLanguagePolicy: 'student' …||
|64|input|"number"|{(event) =&gt; onChange({ ...value, revisionLimit: event.target.value === '' ? 0 : Number(event.target.va…||
|69|select|select|{(event) =&gt; { const revisionTopics = [...(value.revisionTopics ?? ['both', 'both', 'both'…||
|82|textarea|"選填：輸入這一次的建議重點"|{(event) =&gt; { const revisionPrompts = [...value.revisionPrompts]; revisionPr…||
|93|textarea|"選填"|{(event) =&gt; onChange({ ...value, scorePrompt: event.target.value })}||
|97|summary|中文寫作專用設定|見元件||
|101|textarea|"例：檢查段落銜接，指出論述不足之處，提供中文修改例句。"|{event =&gt; { const prompts = [...(value.chineseRevisionPrompts ?? [])]; promp…||
|111|textarea|"例：著重切題程度、內容發展、組織連貫、詞語運用、句法與標點。"|{event =&gt; onChange({ ...value, chineseScorePrompt: event.target.value })}||

## [client/src/components/WritingExamCopyDialog.tsx](../client/src/components/WritingExamCopyDialog.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|19|form|{error && &lt;p role="alert"&gt;{error}&lt;/p&gt;}|{submit}||
|20|input|"checkbox"|{() =&gt; setSelected(value =&gt; value.includes(item.id) ? value.filter(id =&gt; id !== item.id) : [...value, …||
|21|input|input|{event =&gt; setSchool(event.target.value)}|{busy}|
|22|input|input|{event =&gt; setFolder(event.target.value)}|{busy}|
|23|button|{t.cancel}|{onClose}|{busy}|
|23|button|{busy ? t.working : t.copy}|"submit"|{busy &#124;&#124; !selected.length}|

## [client/src/components/WritingExamWorkspace.tsx](../client/src/components/WritingExamWorkspace.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|379|button|{`${guidance.label}：${guidance.description}`}|{() =&gt; toggleHint(hint.level)}||
|406|button|{aiRevisionLabel}{revisionLimit != null ? ` (${revisionUsed}/${revisionLimit})` : ''}|{() =&gt; { if (submitting &#124;&#124; aiBusy &#124;&#124; !hasDraft &#124;&#124; revisionUnavailable &#124;&#124; (revis…||
|425|button|{locale === 'en' ? `View advice ${entry.round}` : `查看第 ${entry.round} 次建議`}|{() =&gt; openFeedbackPanel('revision', entry.feedback, entry.aiUsageLogId)}||
|431|button|{viewRevisionLabel}|{() =&gt; openFeedbackPanel('revision', revisionFeedback, revisionAiUsageLogId)}||
|448|button|{aiScoreLabel}{scoreLimit != null ? ` (${scoreUsed}/${scoreLimit})` : ''}|{() =&gt; { if (submitting &#124;&#124; aiBusy &#124;&#124; !hasDraft &#124;&#124; scoreUnavailable &#124;&#124; (scoreLim…||
|469|button|{viewScoreLabel}|{() =&gt; openFeedbackPanel('score', scoreFeedback, scoreAiUsageLogId)}||
|487|button|{focusWriting ? tr('exam.exitFocusWriting') : tr('exam.focusWriting')}|{() =&gt; setFocusWriting((value) =&gt; !value)}||
|509|input|{tr('exam.emailTo')}|{(e) =&gt; updateEmailPart('to', e.target.value)}|{submitting &#124;&#124; aiBusy}|
|534|input|{tr('exam.emailSubject')}|{(e) =&gt; updateEmailPart('subject', e.target.value)}|{submitting &#124;&#124; aiBusy}|
|555|textarea|{tr('exam.emailBody')}|{(e) =&gt; updateEmailPart('body', e.target.value)}|{submitting &#124;&#124; aiBusy}|
|590|textarea|{writingAreaLabel}|{onChange}|{submitting &#124;&#124; aiBusy}|
|641|button|{tr('practice.closePanel')}|{() =&gt; toggleHint(activeHint.level)}||
|666|button|{tr('practice.closePanel')}|{() =&gt; { onFeedbackPanelClose?.(aiPanel.kind); setAi…||
|689|button|{revisionHistory.some(entry =&gt; entry.aiUsageLogId === aiPanel.aiUsageLogId && entry.adopted) ? tr('pra…|{() =&gt; onAdoptRevision(aiPanel.aiUsageLogId!)}|{submitting &#124;&#124; aiBusy &#124;&#124; !hasDraft &#124;&#124; revisionHistory.some(entry =&gt; entry.aiUsageLogId === aiPanel.aiU…|

## [client/src/components/WritingQuestionEditorFields.tsx](../client/src/components/WritingQuestionEditorFields.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|160|button|{t('questions.previewStudent')}|{() =&gt; setPreviewOpen(true)}||
|168|textarea|{en ? 'Enter the instructions students should follow.' : getDirectionsPlaceholder(type)}|{(e) =&gt; onDirectionsChange(e.target.value)}||
|235|input|{student.namePlaceholder}|{(e) =&gt; student.onNameChange(e.target.value)}||
|241|textarea|{student.responsePlaceholder}|{(e) =&gt; student.onResponseChange(e.target.value)}||
|258|input|{en ? 'First word, e.g. create' : 'word1，例：create'}|{(e) =&gt; onWord1Change(e.target.value)}||
|264|input|{en ? 'Second word, e.g. task' : 'word2，例：task'}|{(e) =&gt; onWord2Change(e.target.value)}||
|277|textarea|{en ? 'Describe the requirements and points students should cover.' : writingPointsPlaceholder}|{(e) =&gt; onWritingPointsChange(e.target.value)}||
|295|input|{en ? 'e.g. groupmembers@example.edu' : '例：groupmembers@example.edu'}|{(event) =&gt; onEmailToChange?.(event.target.value)}||
|304|input|{en ? 'e.g. Meeting about our group project' : '例：Meeting about our group project'}|{(event) =&gt; onEmailSubjectChange?.(event.target.value)}||
|315|summary|{en ? (isChinese ? 'Practice hints' : 'Suggested length and practice hints') : isChinese ? '中文提示設定（練習模…|見元件||
|322|input|{isWritingQuestionType(type) ? (defaultSuggestedWordCount(type) ?? '80–120') : '80–120'}|{(e) =&gt; onSuggestedWordCountChange(e.target.value)}||
|332|button|{en ? 'Add hint' : '新增提示'}|{() =&gt; onHintsChange([...hintHtmls, ''])}||
|346|button|{en ? `Remove hint ${hint.level}` : `刪除提示 ${hint.level}`}|{() =&gt; onHintsChange(hintHtmls.filter((_, hintIndex) =&gt; hintIndex !== index))}||
|354|textarea|{guidance.teacherPlaceholder}|{(e) =&gt; onHintsChange(hintHtmls.map((html, hintIndex) =&gt; hintIndex === index ? e.target.value : html))}||

## [client/src/components/WritingSemanticAnalysis.tsx](../client/src/components/WritingSemanticAnalysis.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|28|button|{t.analyze}|{()=&gt;void analyze()}|{busy&#124;&#124;!before&#124;&#124;!after&#124;&#124;before.key===after.key}|
|28|button|{t.load}|{()=&gt;void load()}|{busy}|
|29|button|{t.retry}|{()=&gt;void analyze(row)}|{busy}|
|30|button|{t.download}|{()=&gt;download(row)}||
|31|summary|{t.drafts}|見元件||

## [client/src/components/WritingVersionReview.tsx](../client/src/components/WritingVersionReview.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|36|summary|{t.title}|見元件||
|38|button|{current ? t.retry : t.load}|{() =&gt; void load()}|{busy}|
|38|button|{t.more}|{() =&gt; void load(true)}|{busy}|
|39|select|{t[key]}|{event =&gt; setter(event.target.value)}||
|40|select|{t.level}|{event =&gt; setLevel(event.target.value as DiffLevel)}||
|42|button|{t.download}|{() =&gt; download(value)}||
|42|summary|{t.feedback}|見元件||

## [client/src/pages/PlatformEntry.tsx](../client/src/pages/PlatformEntry.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|27|a|{`AIEnglishWise ${t('首頁')}`}|"/"||
|27|select|{t('介面語言')}|{event =&gt; changeLanguage(event.target.value as HomeLocale)}||
|27|a|{t('口說')}|"#speaking"||
|27|a|{t('寫作')}|"#writing"||
|27|a|{t('登入')}|"#start"||
|29|a|{t('口說區')}|"/speaking/"||
|29|a|{t('寫作區')}|"/writing"||
|33|a|a|"/speaking/"||
|33|a|a|"/writing"||
|35|a|AIEnglishWise|"/"||

## [client/src/pages/student/ExamResult.tsx](../client/src/pages/student/ExamResult.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|185|Link|{t('result.backList')}|"/student/exams"||
|239|select|{result.runs.map(run =&gt; &lt;option key={run.id} value={run.id}&gt;{locale === 'en' ? 'Session' : '第'} {run.a…|{event =&gt; setSearchParams(previous =&gt; { const next = new URLSearchParams(previous); next.set('sessionI…||
|391|button|{session.reviewStatus === 'open' ? (locale === 'en' ? 'Sent to teacher' : '已送出') : (locale === 'en' ? …|{handleReviewRequest}|{reviewSubmitting &#124;&#124; session.reviewStatus === 'open'}|
|400|Link|{t('result.backList')}|"/student/exams"||
|401|Link|{t('result.home')}|"/"||

## [client/src/pages/student/ExamRoom.tsx](../client/src/pages/student/ExamRoom.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|1654|button|{t('exam.warningConfirm')}|{closeSystemMessage}||
|1700|div|div|{(event) =&gt; event.stopPropagation()}||
|1740|button|{fullscreenPrompt === 'restore' ? t('exam.fullscreenRequiredAction') …|{() =&gt; { if (fullscreenPrompt) { requestFullscreenSilently(); …||
|1761|button|{locale === 'en' ? 'Save and return to exam list' : '儲存並返回考卷列表'}|{async () =&gt; { const saved = await saveAnswerAtIndex(currentIdx, userAnswerRef.curren…|{submitting}|
|1773|div|div|{(event) =&gt; event.stopPropagation()}||
|1809|button|{t('exam.confirmSubmitCancel')}|{cancelSubmitExam}|{submitting &#124;&#124; questionChanging}|
|1817|button|{submitting ? t('exam.saving') : t('exam.confirmSubmitAction')}|{() =&gt; { void confirmSubmitExam(); }}|{submitting &#124;&#124; questionChanging}|
|1957|button|{submitting ? &lt;div className="spinner" /&gt; : t('exam.saveAnswer')}|{handleSaveCurrent}|{submitting &#124;&#124; questionChanging}|

## [client/src/pages/student/StudentExamIntro.tsx](../client/src/pages/student/StudentExamIntro.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|129|button|{t('examIntro.back')}|{() =&gt; navigate('/student/exams')}||
|147|summary|{locale === 'en' ? 'Question instructions and exam details' : '展開題型與考卷詳細說明'}|見元件||
|174|input|input|{(event) =&gt; setInputTest(event.target.value)}||
|186|button|{t('examIntro.back')}|{() =&gt; navigate('/student/exams')}||
|189|button|{exam.sessionStatus === 'in_progress' ? t('examIntro.continue') : t('examIntro.start')}|{handleProceed}|{!keyboardReady &#124;&#124; proceeding &#124;&#124; !classReady}|

## [client/src/pages/student/StudentExams.tsx](../client/src/pages/student/StudentExams.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|196|button|{t('exams.done')}|{() =&gt; handleViewResult(exam.id)}||
|200|button|{exam.sessionStatus === 'in_progress' ? t('practice.continue') : t('practice.enter')}|{() =&gt; handleStartPractice(exam.id, exam.sessionStatus)}||
|208|button|{t('exams.done')}|{() =&gt; handleViewResult(exam.id)}||
|210|button|{exam.sessionStatus === 'in_progress' ? t('exams.continue') : t('exams.readFirst')}|{() =&gt; handleStartExam(exam.id, exam.sessionStatus)}||
|217|button|{locale === 'en' ? 'Start another session' : '再作答一次'}|{() =&gt; navigate(`/student/${exam.kind === 'practice' ? 'practice' : 'exam'}/${exam.id}/intro?newRun=${…||
|247|button|{locale === 'en' ? 'Retry' : '重新載入'}|{() =&gt; setRetry(value =&gt; value + 1)}|{loading}|
|276|button|{locale === 'en' ? 'Previous announcement' : '上一則公告'}|{showPrevAnnouncement}||
|277|button|{announcementPaused ? (locale === 'en' ? 'Resume rotation' : '繼續輪播') : (locale === 'en' ? 'Pause rotat…|{() =&gt; setAnnouncementPaused(value =&gt; !value)}||
|278|button|{locale === 'en' ? 'Next announcement' : '下一則公告'}|{showNextAnnouncement}||
|282|button|{`${locale === 'en' ? 'Announcement' : '公告'} ${index + 1}`}|{(event) =&gt; { event.stopPropagation(); setAnnounceme…||
|306|button|{locale === 'en' ? 'Retry' : '重新載入'}|{() =&gt; setRetry(value =&gt; value + 1)}||
|314|button|"button"|{() =&gt; setActiveTab('assessment')}||
|329|button|"button"|{() =&gt; setActiveTab('practice')}||

## [client/src/pages/student/StudentPassword.tsx](../client/src/pages/student/StudentPassword.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|52|form|{change ? &lt;&gt; &lt;div className="form-group"&gt;&lt;label className="form-label" htmlFor="current-pass…|{submit}||
|62|input|input|{event =&gt; setStudentId(event.target.value)}||
|64|button|{busy ? copy.working : change ? copy.change : copy.request}|"submit"|{busy}|
|66|Link|{copy.staffRecovery}|"/teacher/forgot-password"||
|67|Link|{change && !done ? copy.exams : copy.login}|{change && !done ? '/student/exams' : '/student/login'}||

## [client/src/pages/student/StudentPracticeIntro.tsx](../client/src/pages/student/StudentPracticeIntro.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|101|button|{t('examIntro.back')}|{() =&gt; navigate('/student/exams')}||
|140|button|{t('examIntro.back')}|{() =&gt; navigate('/student/exams')}||
|143|button|{exam.sessionStatus === 'in_progress' ? t('practice.introContinue') : t('practice.introStart')}|{handleProceed}|{proceeding &#124;&#124; !classReady}|

## [client/src/pages/student/StudentPreferences.tsx](../client/src/pages/student/StudentPreferences.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|32|form|form|{save}||
|34|select|select|{event =&gt; { setLanguage(event.target.value); setSaved(false); }}|{busy &#124;&#124; !loaded}|
|36|button|{busy ? text.loading : text.save}|"submit"|{busy &#124;&#124; !loaded}|
|38|button|{text.retry}|{() =&gt; void load()}|{busy &#124;&#124; loading}|
|39|Link|{text.back}|"/student/exams"||

## [client/src/pages/student/WritingPracticeRoom.tsx](../client/src/pages/student/WritingPracticeRoom.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|447|button|{t('practice.backList')}|{() =&gt; navigate('/student/exams')}||
|467|button|{t('practice.saveAndExit')}|{() =&gt; void afterSaving(() =&gt; { navigate('/student/exams'); })}|{submitting &#124;&#124; aiBusy}|
|487|button|{t('practice.retrySave')}|{() =&gt; void afterSaving()}|{submitting &#124;&#124; aiBusy}|

## [client/src/pages/teacher/AntiCheatMonitor.tsx](../client/src/pages/teacher/AntiCheatMonitor.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|168|button|{resolvingIds.has(alert.id) ? t('cheat.processing') : t('cheat.unlock')}|{() =&gt; handleResolve(alert.id, 'unlock')}|{resolvingIds.has(alert.id)}|
|173|button|{t('cheat.terminate')}|{() =&gt; handleResolve(alert.id, 'terminate')}|{resolvingIds.has(alert.id)}|
|186|button|上一頁|{() =&gt; setPage(p =&gt; p - 1)}|{page === 1}|
|188|button|下一頁|{() =&gt; setPage(p =&gt; p + 1)}|{page * 10 &gt;= totalAlerts}|
|227|button|上一頁|{() =&gt; setRecentPage(p =&gt; p - 1)}|{recentPage === 1}|
|229|button|下一頁|{() =&gt; setRecentPage(p =&gt; p + 1)}|{recentPage * 10 &gt;= recentTotal}|

## [client/src/pages/teacher/ClassCredits.tsx](../client/src/pages/teacher/ClassCredits.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|79|button|{title}|{() =&gt; setPanel(panel === 'help' ? null : 'help')}|{busy}|
|86|button|{adjust}|{() =&gt; { setAmount(''); setPanel('edit'); }}|{busy &#124;&#124; balance === undefined}|
|98|dialog|{adjust}|{e =&gt; { if (e.target === e.currentTarget && !busy) setPanel(null); }}||
|101|form|{Number(amount) &gt; 0 && &lt;p aria-live="polite"&gt;NT${(Number(amount) * 10).toLocaleString()}{balance !== u…|{grant}||
|105|input|"number"|{e =&gt; setAmount(e.target.value)}|{busy}|
|110|button|{copy('確認加值','Confirm top-up','Xác nhận nạp')}|"submit"|{busy &#124;&#124; balance === undefined &#124;&#124; !amount}|
|111|button|{copy('取消', 'Cancel', 'Hủy')}|{() =&gt; { setAmount(''); setPanel(null); }}|{busy}|

## [client/src/pages/teacher/ClassManagement.tsx](../client/src/pages/teacher/ClassManagement.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|327|button|{locale === 'en' ? 'Retry' : '重試'}|{() =&gt; { setFailed(false); setAttempt(n =&gt; n + 1); }}||
|1020|ActionMenu|{canManageStudents && ( &lt;&gt; &lt;button type="button" className="action-menu__ite…|見元件||
|1021|button|{t('classes.gradesAndQuestions')}|{() =&gt; navigate(`/teacher/result/${s.id}`)}||
|1030|button|{t('classes.edit')}|{() =&gt; { setEditingStudent(s); setShowStudentModal(true); }}||
|1031|button|{t('classes.removeFromClass')}|{() =&gt; removeStudentFromClass(s.id)}||
|1050|button|← {t('classes.backToList')}|{() =&gt; setSelectedClass(null)}||
|1054|button|{t('classes.manage')}|{openTeacherManageModal}||
|1059|button|{t('classes.import')}|{openImportModal}||
|1062|button|{t('classes.addStudent')}|{() =&gt; { setEditingStudent({ studentId: '', name: '', schoolName: '' }); setShowStudentModal(true); }}||
|1065|button|{t('classes.clearAllStudents')}|{clearClassStudents}||
|1127|form|form|{handleStudentSave}||
|1130|input|input|{e =&gt; setEditingStudent({...editingStudent, studentId: e.target.value})}|{!!editingStudent.id}|
|1135|input|input|{e =&gt; setEditingStudent({...editingStudent, name: e.target.value})}||
|1140|input|input|{e =&gt; setEditingStudent({...editingStudent, schoolName: e.target.value})}||
|1145|input|input|見元件|true|
|1148|button|{t('classes.cancel')}|{() =&gt; setShowStudentModal(false)}||
|1149|button|{t('classes.save')}|"submit"||
|1197|button|{importCancelling ? t('classes.cancelling') : t('classes.cancelImport')}|{handleCancelImport}|{importCancelling}|
|1237|button|{t('classes.backToEdit')}|{() =&gt; setImportPreview([])}|{importSubmitting &#124;&#124; importParsing}|
|1238|button|{t('classes.cancel')}|{closeImportModal}|{importSubmitting}|
|1239|button|{importSubmitting ? t('classes.importing') : t('classes.confirmImport')}|{handleConfirmImport}|{importSubmitting &#124;&#124; importParsing}|
|1251|button|{t('classes.excelImport')}|{() =&gt; selectImportMode('excel')}||
|1254|button|{t('classes.textImport')}|{() =&gt; selectImportMode('text')}||
|1259|button|取消|{closeImportModal}||
|1270|input|"file"|{handleExcelUpload}|{importParsing}|
|1276|select|{excelSheetNames.map((name) =&gt; ( &lt;option key={name} value={name}&gt;{name}&lt;/opt…|{(e) =&gt; setSelectedExcelSheet(e.target.value)}|{importParsing}|
|1290|button|改用文字匯入|{() =&gt; selectImportMode('text')}||
|1291|button|返回|{() =&gt; setImportMode(null)}||
|1292|button|取消|{closeImportModal}||
|1294|button|{importParsing ? '解析中…' : '載入工作表'}|{handleLoadSelectedExcelSheet}|{importParsing &#124;&#124; !selectedExcelSheet}|
|1304|textarea|{'學校名稱 111000 王小明\n學校名稱 111001 李小華'}|{e =&gt; setImportText(e.target.value)}|{importParsing}|
|1309|button|改用 Excel 匯入|{() =&gt; selectImportMode('excel')}||
|1310|button|返回|{() =&gt; setImportMode(null)}||
|1311|button|取消|{closeImportModal}||
|1312|button|{importParsing ? '解析中…' : '檢視資料'}|{handleTextPreview}|{importParsing}|
|1330|select|select|{(e) =&gt; setSelectedTeacherRole((e.target.value === 'owner' ? 'owner' : 'member'))}|{assigningTeacher}|
|1355|input|"checkbox"|{() =&gt; toggleTeacherSelection(teacher.id)}|{assigningTeacher}|
|1391|ActionMenu|ActionMenu|見元件||
|1392|button|移除|{() =&gt; handleRemoveTeacher(Number(row.teacher?.id ?? row.teacherId))}||
|1415|button|{t('classes.cancel')}|{closeTeacherManageModal}|{assigningTeacher}|
|1418|button|{assigningTeacher ? t('classes.processing') : t('classes.invite')}|{handleAssignTeacher}|{selectedTeacherIds.length === 0 &#124;&#124; assigningTeacher &#124;&#124; teachersLoading}|
|1439|select|{t('classSort.aria')}|{(e) =&gt; setClassSortMode(e.target.value as ClassSortMode)}||
|1453|button|{t(label)}|{() =&gt; setClassListLayout(id)}||
|1468|button|{t('classes.importClass')}|{() =&gt; setShowClassImport(true)}||
|1472|button|{t('classes.create')}|{() =&gt; setShowClassModal(true)}||
|1481|button|{locale === 'en' ? 'Retry' : '重試'}|{fetchClasses}||
|1485|button|"button"|{() =&gt; setPreviewId(c.id)}||
|1496|button|{locale === 'en' ? 'Manage students' : '學生管理'}|{() =&gt; setSelectedClass(preview)}||
|1508|div|div|{() =&gt; setSelectedClass(c)}||
|1516|button|{c.name}|"button"||
|1522|div|div|{(e) =&gt; e.stopPropagation()}||
|1523|ActionMenu|ActionMenu|見元件||
|1524|button|{t('classes.edit')}|{() =&gt; { setEditingClassId(c.id); setNewClass({name:c.name, description:c.description&#124;&#124;''}); setShowCl…||
|1531|button|{t('classes.delete')}|{() =&gt; deleteClass(c.id)}||
|1565|Link|{c.name}|{`?classId=${c.id}`}||
|1575|ActionMenu|ActionMenu|見元件||
|1576|button|{t('classes.edit')}|{() =&gt; { setEditingClassId(c.id); setNewClass({name:c.name, description:c.description&#124;&#124;''}); setShowCl…||
|1583|button|{t('classes.delete')}|{() =&gt; deleteClass(c.id)}||
|1635|button|{t('classes.backToEdit')}|{() =&gt; setClassImportPreview([])}|{classImportSubmitting &#124;&#124; classImportParsing}|
|1636|button|{t('classes.cancel')}|{closeClassImportModal}|{classImportSubmitting}|
|1637|button|{classImportSubmitting ? t('classes.importing') : t('classes.confirmImport')}|{handleConfirmClassImport}|{classImportSubmitting &#124;&#124; classImportParsing}|
|1647|button|{t('classes.excelImport')}|{() =&gt; setClassImportMode('excel')}||
|1650|button|{t('classes.textImport')}|{() =&gt; setClassImportMode('text')}||
|1655|button|取消|{closeClassImportModal}||
|1664|input|"file"|{handleClassExcelUpload}|{classImportParsing}|
|1670|select|{classExcelSheetNames.map((name) =&gt; &lt;option key={name} value={name}&gt;{name}&lt;/option&gt;)}|{(e) =&gt; setSelectedClassExcelSheet(e.target.value)}||
|1677|button|更換匯入方式|{() =&gt; setClassImportMode(null)}|{classImportParsing}|
|1678|button|{t('classes.cancel')}|{closeClassImportModal}|{classImportParsing}|
|1679|button|{classImportParsing ? t('classes.parsing') : t('classes.loadSheet')}|{handleLoadSelectedClassExcelSheet}|{classImportParsing &#124;&#124; !selectedClassExcelSheet}|
|1688|textarea|{'班級名稱,說明\nA班,114-2 寫作測驗 A 級\nB班,114-2 寫作測驗 B 級'}|{(e) =&gt; setClassImportText(e.target.value)}|{classImportParsing}|
|1698|button|{t('classes.back')}|{() =&gt; setClassImportMode(null)}|{classImportParsing}|
|1699|button|{t('classes.cancel')}|{closeClassImportModal}|{classImportParsing}|
|1700|button|{classImportParsing ? t('classes.parsing') : t('classes.preview')}|{handleClassTextPreview}|{classImportParsing}|
|1714|form|form|{handleClassSave}||
|1717|input|input|{e =&gt; setNewClass({...newClass, name: e.target.value})}||
|1721|textarea|textarea|{e =&gt; setNewClass({...newClass, description: e.target.value})}||
|1724|button|{t('classes.cancel')}|{() =&gt; { setShowClassModal(false); setEditingClassId(null); setNewClass({name:'', description:''}); }}||
|1725|button|{editingClassId ? t('classes.save') : '新增'}|"submit"||

## [client/src/pages/teacher/ExamManagement.tsx](../client/src/pages/teacher/ExamManagement.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|220|input|{locale === 'en' ? 'Search selected teacher’s assessments' : '搜尋所選老師的考卷'}|{e =&gt; setSearch(e.target.value)}|{!selectedTeacher}|
|222|button|{t('exams.create')}|{openCreateModal}||
|229|select|{schools.map(value =&gt; &lt;option key={value} value={value}&gt;{JSON.parse(value) &#124;&#124; (locale === 'en' ? 'Unca…|{event =&gt; selectScope('school', event.target.value)}|{loading &#124;&#124; loadError}|
|230|select|{teachers.map(item =&gt; &lt;option key={item.id} value={item.id}&gt;{item.name}{teachers.filter(other =&gt; other…|{event =&gt; selectScope('teacher', event.target.value)}|{!school &#124;&#124; loading &#124;&#124; loadError}|
|236|button|{locale === 'en' ? 'Retry' : '重新載入'}|{fetchExams}||
|282|ActionMenu|{canManageExams && e.canManage !== false && &lt;button type="button" className="action-menu__item" onClic…|見元件||
|283|button|{t('exams.manageQuestions')}|{() =&gt; navigate(`/teacher/questions?examId=${e.id}`)}||
|284|button|{t('exams.edit')}|{() =&gt; openEditModal(e)}||
|286|button|{examActionId === e.id ? t('exams.copying') : t('exams.copy')}|{() =&gt; handleCopy(e.id)}|{examActionId !== null}|
|291|button|{examActionId === e.id ? t('exams.publishing') : t('exams.publish')}|{async () =&gt; { if (examActionId !== null) return; …|{examActionId !== null}|
|312|button|{examActionId === e.id ? t('exams.processing') : t('exams.unpublish')}|{async () =&gt; { if ( !(await confirm({ …|{examActionId !== null}|
|343|button|{t('exams.delete')}|{() =&gt; handleDelete(e.id)}||
|358|form|form|{handleSave}||
|363|input|input|{e =&gt; setNewExam({ ...newExam, title: e.target.value })}||
|365|input|input|{event =&gt; setNewExam({ ...newExam, schoolName: event.target.value })}||
|365|input|input|{event =&gt; setNewExam({ ...newExam, folderName: event.target.value })}||
|372|input|"checkbox"|{() =&gt; toggleClassId(c.id)}||
|381|select|select|{e =&gt; setNewExam({ ...newExam, kind: e.target.value })}||
|392|input|"number"|{(e) =&gt; setNewExam({ ...newExam, timeLimit: Number(e.target.value) })}||
|397|input|"number"|{event =&gt; setNewExam({ ...newExam, maxRuns: Number(event.target.value) })}||
|402|input|"datetime-local"|{(e) =&gt; setNewExam({ ...newExam, startTime: e.target.value })}||
|407|input|"datetime-local"|{(e) =&gt; setNewExam({ ...newExam, endTime: e.target.value })}||
|422|button|{t('exams.cancel')}|{() =&gt; setShowModal(false)}|{saveSubmitting}|
|423|button|{saveSubmitting ? t('exams.saving') : editingExamId ? t('exams.saveChanges') : t('exams.saveAndAdd')}|"submit"|{saveSubmitting}|

## [client/src/pages/teacher/ForgotPassword.tsx](../client/src/pages/teacher/ForgotPassword.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|40|form|{error && &lt;div className="alert alert-danger mb-md" role="alert"&gt;{error}&lt;/div&gt;}|{handleSubmit}||
|43|input|{t('login.emailPlaceholder')}|{(e) =&gt; setEmail(e.target.value)}||
|57|button|{loading ? &lt;span role="status"&gt;{t('forgot.submit')}…&lt;/span&gt; : t('forgot.submit')}|"submit"|{loading}|
|69|Link|{t('forgot.goReset')}|{`/teacher/reset-password?email=${encodeURIComponent(email.trim())}`}||
|76|Link|{t('forgot.back')}|"/teacher/login"||
|82|Link|{t('forgot.remember')}|"/teacher/login"||

## [client/src/pages/teacher/PlatformTeacherProvisioning.tsx](../client/src/pages/teacher/PlatformTeacherProvisioning.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|100|form|{platforms.includes('speaking') && &lt;small&gt;{en ? 'Manage Speaking accounts in Speaking. Existing passwo…|{submit}||
|104|input|input|{e =&gt; setName(e.target.value)}||
|107|input|"email"|{e =&gt; setEmail(e.target.value)}||
|111|select|select|{e =&gt; setRole(e.target.value === 'admin' ? 'admin' : 'teacher')}|{!!existing}|
|119|input|"checkbox"|{e =&gt; { setPlatforms(e.target.checked ? [...platforms, platform] : platforms.filter(p …||
|132|a|{en ? 'Sign in as a Speaking administrator' : '登入口說管理員帳號'}|"/speaking/login"||
|135|button|{finished ? (en ? 'Done' : '完成') : t('accounts.cancel')}|{onClose}|{busy}|
|136|button|{busy ? (en ? 'Working…' : '處理中…') : locked ? (en ? 'Retry' : '重試未完成的平台') : existing ? (en ? 'Enable' …|"submit"|{busy &#124;&#124; tooLong &#124;&#124; !platforms.length &#124;&#124; !name.trim()}|

## [client/src/pages/teacher/QuestionManagement.tsx](../client/src/pages/teacher/QuestionManagement.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|795|button|{t('questions.backToExams')}|{() =&gt; navigate('/teacher/exams')}||
|806|button|{t('questions.importChoice')}|{() =&gt; { resetImportState(); setShowImportModal(true); …||
|815|button|{t('questions.addSingle')}|{() =&gt; { resetForm(); setShowAdd(true); }}||
|833|button|{locale === 'en' ? 'Retry' : '重新載入'}|{() =&gt; void fetchExams()}||
|840|select|{questionClasses.map(c =&gt; &lt;option key={c.id} value={c.id}&gt;{c.name}&lt;/option&gt;)}|{(event) =&gt; { questionRequestRef.current += 1; setQLoading(false…||
|852|select|{visibleExams.map((ex) =&gt; ( &lt;option key={ex.id} value={ex.id}&gt; {ex…|{(e) =&gt; selectExam(Number(e.target.value))}||
|892|button|{locale === 'en' ? 'Retry' : '重新載入'}|{() =&gt; void fetchQuestions(selectedExamId)}||
|924|select|select|{(e) =&gt; { const nextType = e.target.value; …||
|954|input|"number"|{(e) =&gt; setMaxPoints(Number(e.target.value))}||
|963|input|"number"|{(e) =&gt; setQuestionTimeLimit(Number(e.target.value))}||
|1007|button|{t('questions.previewStudent')}|{() =&gt; setStudentPreviewOpen(true)}||
|1053|input|{t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })}|{(e) =&gt; { const newOpts = [...options]; …||
|1066|input|{t('questions.answerPlaceholder')}|{(e) =&gt; setAnswer(e.target.value)}||
|1075|button|{t('questions.save')}|{() =&gt; handleEdit(q.id)}||
|1078|button|{t('questions.cancel')}|{() =&gt; setEditingId(null)}||
|1114|button|{materialLabels(locale).title}|{() =&gt; setMaterialQuestionId(q.id)}||
|1115|button|{t('questions.edit')}|{() =&gt; startEdit(q)}|{!canManageSelected}|
|1125|button|{t('questions.delete')}|{() =&gt; handleDelete(q.id)}|{!canManageSelected}|
|1151|form|{timed && &lt;div className="form-group mb-md"&gt; &lt;label className="form-label"&gt;{t('question…|{handleAdd}||
|1154|select|select|{(e) =&gt; { const nextType = e.target.value; changeQuestionType(ne…||
|1185|input|"number"|{(e) =&gt; setMaxPoints(Number(e.target.value))}||
|1201|input|"number"|{(e) =&gt; setQuestionTimeLimit(Number(e.target.value))}||
|1247|button|{t('questions.previewStudent')}|{() =&gt; setStudentPreviewOpen(true)}||
|1293|input|{t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })}|{(e) =&gt; { const newOpts = [...options]; newOpts[i] =…||
|1308|input|{t('questions.answerPlaceholder')}|{(e) =&gt; setAnswer(e.target.value)}||
|1320|button|{t('questions.cancel')}|{() =&gt; setShowAdd(false)}||
|1323|button|{t('questions.confirmAdd')}|"submit"||
|1375|button|{t('questions.backToEdit')}|{() =&gt; setImportPreview([])}|{importSubmitting}|
|1383|button|{t('questions.cancel')}|{closeImportModal}|{importSubmitting}|
|1391|button|{importSubmitting ? t('questions.importing') : t('questions.confirmImport')}|{handleBulkImport}|{importSubmitting &#124;&#124; !!importError}|
|1408|button|{t('questions.txtImport')}|{() =&gt; setImportMode('txt')}||
|1411|button|{t('questions.excelImport')}|{() =&gt; setImportMode('excel')}||
|1414|button|{t('questions.wordImport')}|{() =&gt; setImportMode('word')}||
|1419|button|{t('questions.cancel')}|{closeImportModal}||
|1432|input|"file"|{handleTxtUpload}|{importParsing}|
|1441|textarea|{ '1. What is the capital of Taiwan?\nA. Taipei\nB. Kaohsiung\nC. Tainan\nD. Taic…|{(e) =&gt; setImportText(e.target.value)}|{importParsing}|
|1453|button|{locale === 'en' ? 'Back' : '返回'}|{() =&gt; setImportMode(null)}||
|1456|button|{t('questions.cancel')}|{closeImportModal}||
|1459|button|{importParsing ? t('questions.parsing') : t('questions.preview')}|{parseTxtImport}|{importParsing}|
|1472|input|"file"|{handleExcelUpload}|{importParsing}|
|1484|select|{excelSheetNames.map((name) =&gt; ( &lt;option key={name} value={name}&gt; …|{(e) =&gt; setSelectedExcelSheet(e.target.value)}|{importParsing}|
|1500|button|{locale === 'en' ? 'Back' : '返回'}|{() =&gt; setImportMode(null)}||
|1503|button|{t('questions.cancel')}|{closeImportModal}||
|1507|button|{importParsing ? t('questions.parsing') : t('questions.loadSheet')}|{handleLoadSelectedExcelSheet}|{importParsing &#124;&#124; !selectedExcelSheet}|
|1526|input|"file"|{handleWordUpload}|{importParsing}|
|1537|button|{locale === 'en' ? 'Back' : '返回'}|{() =&gt; setImportMode(null)}||
|1540|button|{t('questions.cancel')}|{closeImportModal}||
|1552|button|{materialLabels(locale).close}|{() =&gt; setMaterialQuestionId(null)}||

## [client/src/pages/teacher/ResetPassword.tsx](../client/src/pages/teacher/ResetPassword.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|54|form|{error && &lt;div className="alert alert-danger mb-md" role="alert"&gt;{error}&lt;/div&gt;}|{handleSubmit}||
|57|input|{t('login.emailPlaceholder')}|{(e) =&gt; setEmail(e.target.value)}||
|71|input|{t('reset.tokenPlaceholder')}|{(e) =&gt; setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}||
|119|button|{loading ? &lt;span className="spinner" role="status" aria-label={locale === 'en' ? 'Resetting password' …|"submit"|{loading}|
|132|Link|{t('reset.loginNow')}|"/teacher/login"||

## [client/src/pages/teacher/ResultsView.tsx](../client/src/pages/teacher/ResultsView.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|425|ActionMenu|{canGrade && ( &lt;button type="button" className="action-menu…|見元件||
|426|button|{t('results.viewDetail')}|{() =&gt; { if (typeof r.student?.id === 'number') { navigate(`/teacher/r…|{typeof r.student?.id !== 'number'}|
|437|button|{regradingSessionId === r.id ? t('results.regradeSending') : t('results.regradeButton')}|{() =&gt; handleTriggerScoring(r.id)}|{regradingSessionId === r.id &#124;&#124; r.hasAiQueued &#124;&#124; r.hasAiGrading}|
|457|button|{batchGrading ? t('results.batchSending') : t('results.batchButton')}|{handleBatchEssayGrade}|{ batchGrading &#124;&#124; !selectedClassId &#124;&#124; selectedExamI…|
|471|button|{t('results.exportExcel')}|{handleExport}|{results.length === 0}|
|474|button|{!selectedExamId ? t('results.exportNeedExam') : t('results.exportMetricsTitle')}|{() =&gt; void handleExportResearchCsv('metrics')}|{!selectedExamId &#124;&#124; exportingResearch !== null}|
|483|button|{!selectedExamId ? t('results.exportNeedExam') : t('results.exportRawTitle')}|{() =&gt; void handleExportResearchCsv('raw')}|{!selectedExamId &#124;&#124; exportingResearch !== null}|
|496|select|select|{event=&gt;setHistoryScope(event.target.value as 'current'&#124;'all')}||
|497|input|"number"|{event=&gt;setAttemptNumber(event.target.value)}||
|500|input|"date"|{(event) =&gt; setSelectedDate(event.target.value)}||

## [client/src/pages/teacher/StudentPasswordRequests.tsx](../client/src/pages/teacher/StudentPasswordRequests.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|45|button|{copy.refresh}|{() =&gt; { void load(); }}|{loading &#124;&#124; busy}|
|56|button|{copy.reset}|{() =&gt; { void reset(row); }}|{busy}|

## [client/src/pages/teacher/StudentResultDetail.tsx](../client/src/pages/teacher/StudentResultDetail.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|303|input|"number"|{(e) =&gt; setScoreIn(e.target.value)}||
|318|input|{t('studentResult.feedbackPlaceholder')}|{(e) =&gt; setFbIn(e.target.value)}||
|328|button|{savingAnswerId === ans.id ? t('studentResult.saving') : t('studentResult.saveScore')}|{() =&gt; void submitManual()}|{savingAnswerId === ans.id}|
|437|button|{t('studentResult.back')}|{() =&gt; { const from = searchParams.get('from'); from?.startsWith('/teacher/results?') ? navigate(from)…||
|467|button|{resolvingReviewSessionId === session.id ? t('studentResult.resolving') : t('studentResult.resolveButt…|{() =&gt; void handleResolveReview(session)}|{resolvingReviewSessionId === session.id}|

## [client/src/pages/teacher/SystemManagement.tsx](../client/src/pages/teacher/SystemManagement.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|130|form|form|{saveAnnouncement}||
|134|input|{t('system.announcementPlaceholder')}|{(e) =&gt; setAnnouncementTitle(e.target.value)}||
|144|input|"checkbox"|{(e) =&gt; setAnnouncementActive(e.target.checked)}||
|154|textarea|{t('system.announcementContentPlaceholder')}|{(e) =&gt; setAnnouncementContent(e.target.value)}||
|165|button|{announcementSaving ? t('system.saving') : editingAnnouncementId ? t('system.update') : t('system.crea…|"submit"|{announcementSaving}|
|169|button|{t('system.cancelEdit')}|{resetAnnouncementForm}||
|194|button|{t('system.edit')}|{() =&gt; editAnnouncement(announcement)}||
|197|button|{t('system.delete')}|{() =&gt; deleteAnnouncement(announcement.id)}||
|236|button|{t('system.prevPage')}|{() =&gt; setStudentPage((p) =&gt; Math.max(1, p - 1))}|{studentPage &lt;= 1}|
|247|button|{t('system.nextPage')}|{() =&gt; setStudentPage((p) =&gt; p + 1)}|{studentPage &gt;= studentTotalPages}|

## [client/src/pages/teacher/TeacherAccounts.tsx](../client/src/pages/teacher/TeacherAccounts.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|406|button|{t('accounts.importAccounts')}|{() =&gt; { resetImportState(); setShowImportModal(true); …||
|416|button|{t('accounts.create')}|{() =&gt; setProvision('new')}||
|446|select|{teacherRow.name + ' ' + t('accounts.role')}|{(e) =&gt; void handleUpdateRole(teacherRow, e.target.value as TeacherRole)}|{(myId !== null && teacherRow.id === myId) &#124;&#124; updatingRoleId === teacherRow.id}|
|462|button|{en ? 'Add credits' : '加值'}|{() =&gt; setGrant({ id: teacherRow.id, amount: '', key: crypto.randomUUID() })}||
|482|button|{t('accounts.confirm')}|{() =&gt; handleResetPassword(teacherRow.id)}||
|485|button|{t('accounts.cancel')}|{() =&gt; setResetId(null)}||
|490|ActionMenu|ActionMenu|見元件||
|491|button|{en ? 'Enable' : '開通'}|{() =&gt; setProvision(teacherRow)}||
|494|button|{t('accounts.resetPassword')}|{() =&gt; setResetId(teacherRow.id)}||
|497|button|{myId !== null && teacherRow.id === myId ? t('accounts.cannotDeleteSelf') : undefined}|{() =&gt; handleDeleteTeacher(teacherRow.id, teacherRow.email)}|{myId !== null && teacherRow.id === myId}|
|527|form|form|{addCredits}||
|533|input|"number"|{e =&gt; setGrant({ ...grant, amount: e.target.value, key: crypto.randomUUID() })}|{savingGrant}|
|538|button|{t('accounts.cancel')}|{() =&gt; setGrant(null)}|{savingGrant}|
|541|button|{en ? 'Confirm top-up' : '確認加值'}|"submit"|{savingGrant}|
|586|button|{t('accounts.backToEdit')}|{() =&gt; setImportPreview([])}|{importSubmitting}|
|589|button|{t('accounts.cancel')}|{closeImportModal}|{importSubmitting}|
|592|button|{importSubmitting ? t('accounts.importing') : t('accounts.confirm')}|{handleConfirmImport}|{importSubmitting &#124;&#124; !!importError}|
|604|button|{t('accounts.excelImport')}|{() =&gt; setImportMode('excel')}||
|607|button|{t('accounts.textImport')}|{() =&gt; setImportMode('text')}||
|612|button|{t('accounts.cancel')}|{closeImportModal}||
|625|input|"file"|{handleExcelUpload}|{importParsing}|
|631|select|{excelSheetNames.map((name) =&gt; ( &lt;option key={name} value={name}&gt;{name}&lt;/opti…|{(e) =&gt; setSelectedExcelSheet(e.target.value)}|{importParsing}|
|645|button|{t('accounts.switchToText')}|{() =&gt; setImportMode('text')}||
|648|button|{t('accounts.back')}|{() =&gt; setImportMode(null)}||
|651|button|{t('accounts.cancel')}|{closeImportModal}||
|655|button|{importParsing ? t('accounts.parsing') : t('accounts.loadSheet')}|{handleLoadSelectedExcelSheet}|{importParsing &#124;&#124; !selectedExcelSheet}|
|667|textarea|{'teacher1@example.com,王老師,Password123,teacher\nadmin@example.com,管理員,Password123,admin'}|{(e) =&gt; setImportText(e.target.value)}|{importParsing}|
|677|button|{t('accounts.switchToExcel')}|{() =&gt; setImportMode('excel')}||
|680|button|{t('accounts.back')}|{() =&gt; setImportMode(null)}||
|683|button|{t('accounts.cancel')}|{closeImportModal}||
|686|button|{importParsing ? t('accounts.parsing') : t('accounts.preview')}|{handleTextPreview}|{importParsing}|

## [client/src/pages/teacher/TeacherDashboard.tsx](../client/src/pages/teacher/TeacherDashboard.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|115|button|{locale === 'en' ? 'Retry' : '重試'}|{fetchStats}||
|149|button|查看|{() =&gt; navigate(`/teacher/result/${log.studentId}`)}||
|156|button|{regradingReviewId === log.id ? '送出中…' : '重新AI批改'}|{() =&gt; void handleRegradeReviewLog(log)}|{regradingReviewId === log.id}|
|164|button|{resolvingReviewId === log.id ? '處理中…' : '標記已完成'}|{() =&gt; void handleResolveReviewLog(log)}|{resolvingReviewId === log.id}|
|224|form|form|{handleChangePassword}||
|238|button|{savingPassword ? (t('dashboard.savingPassword')) : (t('dashboard.save…|"submit"|{savingPassword}|
|265|button|{en ? 'Retry' : '重試'}|{() =&gt; setRetry(n =&gt; n + 1)}||
|267|Link|{en ? 'Create a class' : '建立班級'}|"/teacher/classes"||
|268|select|{rows.map(row =&gt; &lt;option key={row.id} value={row.id}&gt;{row.name}&lt;/option&gt;)}|{e =&gt; setSelected(e.target.value)}||
|408|button|{locale === 'en' ? 'Close menu' : '關閉選單'}|{() =&gt; setTeacherMenuOpen(false)}||
|423|button|{locale === 'en' ? 'Close menu' : '關閉選單'}|{() =&gt; setTeacherMenuOpen(false)}||
|441|Link|{item.label}|{() =&gt; setTeacherMenuOpen(false)}||
|476|Link|{locale === 'en' ? 'Return to dashboard' : '返回儀表板'}|"/teacher/overview"||

## [speaking/apps/web/src/App.tsx](../speaking/apps/web/src/App.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|63|Link|口說首頁 / Speaking home / Trang chủ|"/"||

## [speaking/apps/web/src/app/AppLayout.tsx](../speaking/apps/web/src/app/AppLayout.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|64|NavLink|{t('security.title')}|"/account-security"||
|65|Link|{label}|{`/teaching?section=${key}`}||
|68|NavLink|{t('nav.settings')}|"/settings"||
|70|NavLink|{t(item.labelKey)}|{item.to}||
|74|a|Writing|"/writing"||
|88|button|Speaking|"button"||
|92|a|{locale === 'zh-TW' ? '首頁' : locale === 'vi' ? 'Trang chủ' : 'Home'}|"/"||
|93|Link|{user?.name}|"/teaching"||
|94|button|{t('auth.logout')}|{() =&gt; { setSigningOut(true); void signOut().then(() =&gt; window.location.assign('/s…|{signingOut}|

## [speaking/apps/web/src/app/UserMenu.tsx](../speaking/apps/web/src/app/UserMenu.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|38|button|"button"|{() =&gt; { initialFocus.current = 'first'; setOpen((value) =&gt; !value); }}||
|97|Link|{t('nav.settings')}|{() =&gt; { setOpen(false); buttonRef.current?.focus(); }}||
|111|Link|{t('security.title')}|{() =&gt; { setOpen(false); buttonRef.current?.focus(); }}||
|117|button|{t('auth.logout')}|{() =&gt; { setOpen(false); buttonRef.current?.focus(); void…||

## [speaking/apps/web/src/features/auth/AdminSwitchPage.tsx](../speaking/apps/web/src/features/auth/AdminSwitchPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|39|a|{copy[2]}|{writing ? '/speaking/writing/login' : '/speaking/login'}||

## [speaking/apps/web/src/features/auth/LoginPage.tsx](../speaking/apps/web/src/features/auth/LoginPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|86|Link|Speaking|"/login"||
|87|Link|Writing|"/writing/login"||
|92|form|{error && &lt;p role="alert" className="text-sm text-danger"&gt;{t(error)}&lt;/p&gt;}|{event =&gt; void submit(event)}||
|98|Button|{submitting ? t('auth.submitting') : t('auth.login')}|"submit"|{submitting}|
|102|a|{t('security.forgot')}|"/student/forgot-password"||
|103|Link|{t('security.forgot')}|"/forgot-password"||

## [speaking/apps/web/src/features/auth/PasswordField.tsx](../speaking/apps/web/src/features/auth/PasswordField.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|17|input|{visible ? 'text' : 'password'}|{visible ? 'text' : 'password'}|{disabled}|
|21|button|{action}|{() =&gt; setVisible(value =&gt; !value)}|{disabled}|

## [speaking/apps/web/src/features/auth/PasswordRecoveryPage.tsx](../speaking/apps/web/src/features/auth/PasswordRecoveryPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|33|form|form|{event =&gt; void submit(event)}||
|35|select|select|{event =&gt; { setKind(event.target.value); setSent(false); setError(''); setCode(''); setPassword(''); s…|{busy}|
|39|Button|{busy ? t('auth.submitting') : t(kind === 'student' ? 'security.request' : 'security.sendCode')}|"submit"|{busy}|
|42|form|form|{event =&gt; void submit(event, true)}||
|46|Button|{busy ? t('auth.submitting') : t('security.savePassword')}|"submit"|{busy}|
|50|Link|{t('security.backLogin')}|"/login"||

## [speaking/apps/web/src/features/auth/PublicAuthLayout.tsx](../speaking/apps/web/src/features/auth/PublicAuthLayout.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|14|a|{`AIEnglishWise · ${section}`}|"/"||
|15|select|{LOCALES.map(value =&gt; &lt;option key={value} value={value}&gt;{LOCALE_LABELS[value]}&lt;/option&gt;)}|{event =&gt; setLocale(event.target.value as typeof locale)}||

## [speaking/apps/web/src/features/home/HomePage.tsx](../speaking/apps/web/src/features/home/HomePage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|29|Link|{t('home.startPractice')}|"/practice"||
|30|Link|{t('home.startMock')}|"/mock"||

## [speaking/apps/web/src/features/materials/MaterialsPage.tsx](../speaking/apps/web/src/features/materials/MaterialsPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|56|Button|{copy.clear}|{() =&gt; setSearch('')}||
|66|Button|{copy.clear}|{() =&gt; setSearch('')}||
|78|summary|{t('task.hintLevel', { level: hint.level })}{hint.locale !== locale ? ` (${hint.locale})` : ''}|見元件||
|91|Link|{t('progress.practiceAgain')}|{`/practice/${item.id}`}||

## [speaking/apps/web/src/features/mock/MockPage.tsx](../speaking/apps/web/src/features/mock/MockPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|53|Button|{t(busy ? 'common.loading' : 'assessment.start')}|{() =&gt; void start(exam.examId, exam.classId)}|{busy &#124;&#124; !exam.canStart}|
|54|Button|{t(session.status === 'IN_PROGRESS' ? 'assessment.resume' : 'assessment.result')}|{() =&gt; setParams({ session: session.id })}||
|80|Button|{t('assessment.submit')}|{() =&gt; void finish()}|{busy}|
|84|Link|{attempt.score ? scoreLabel(attempt.score) : attempt.recordingRun?.reason && ['BLANK', 'TOO_SHORT'].in…|{`/progress/${attempt.id}`}||
|90|Button|{t('common.back')}|{onExit}||
|152|audio|audio|{recorder.url}||
|155|Button|{t(['recording', 'paused'].includes(recorder.status) ? 'speak.stop' : 'speak.record')}|{() =&gt; ['recording', 'paused'].includes(recorder.status) ? recorder.stop() : void recorder.start()}|{busy &#124;&#124; uploaded &#124;&#124; recorder.syncing &#124;&#124; clock.phase !== 'answering' &#124;&#124; ['requesting','blocked'].inclu…|
|156|Button|{t(uploaded ? 'speak.submitted' : error ? 'recording.retryUpload' : 'speak.submit')}|{() =&gt; void save()}|{busy &#124;&#124; uploaded &#124;&#124; recorder.syncing &#124;&#124; !recorder.blob &#124;&#124; recorder.status !== 'recorded'}|
|157|Button|{t('progress.next')}|{() =&gt; void advance(false)}|{busy &#124;&#124; !uploaded}|
|158|Button|{t('assessment.skip')}|{() =&gt; void advance(true)}|{busy &#124;&#124; uploaded &#124;&#124; ['recording', 'paused', 'requesting'].includes(recorder.status)}|

## [speaking/apps/web/src/features/practice/PracticePage.tsx](../speaking/apps/web/src/features/practice/PracticePage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|79|select|{data?.map((exam) =&gt; &lt;option key={exam.id} value={exam.id}&gt;{exam.name}&lt;/option&gt;)}|{(event) =&gt; setExamFilter(event.target.value)}||
|86|select|{AUTHORING_TASK_TYPES.map((type) =&gt; &lt;option key={type} value={type}&gt;{t(`task.${type}`)}&lt;/option&gt;)}|{(event) =&gt; setTypeFilter(event.target.value)}||
|92|Button|{copy.clear}|{clearFilters}||
|126|summary|{section.title}|見元件||
|133|Link|{task.questionNo && ( &lt;span className="tabular shrink-0 text-ink-soft"&gt;{task.qu…|{`/practice/${task.id}`}||

## [speaking/apps/web/src/features/progress/AttemptFeedback.tsx](../speaking/apps/web/src/features/progress/AttemptFeedback.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|44|Button|{t(`feedback.${kind}`)}|{() =&gt; void generate(kind)}|{busy &#124;&#124; query.data!.closed &#124;&#124; query.data!.used[kind] &gt;= query.data!.limits[kind]}|
|47|Button|{t('common.retry')}|{() =&gt; void generate(row.kind as 'advice'&#124;'score', row.id)}|{busy}|
|50|form|form|{event =&gt; { event.preventDefault(); void review(); }}||
|50|select|{[1,1.5,2,2.5,3,3.5,4,4.5,5].map(value =&gt; &lt;option key={value} value={value}&gt;{value.toFixed(1)} / 5&lt;/op…|{event =&gt; setDimensions({ ...dimensions, [key]: Number(event.target.value) })}||
|50|textarea|textarea|{event =&gt; setReason(event.target.value)}||
|50|Button|{t('feedback.saveReview')}|"submit"|{busy &#124;&#124; reason.trim().length &lt; 4}|

## [speaking/apps/web/src/features/progress/AttemptPage.tsx](../speaking/apps/web/src/features/progress/AttemptPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|90|Button|{t(creditMessage ? 'credit.retryScore' : 'common.retry')}|{() =&gt; void scoreRecording(true)}|{retrying}|
|94|audio|audio|{audio}||
|96|Button|{t(loadingAudio ? 'common.loading' : 'speak.playback')}|{() =&gt; void loadAudio()}|{loadingAudio}|
|103|Button|{t('common.retry')}|{() =&gt; void loadAudio()}|{loadingAudio}|
|144|Button|{t('history.requestScore')}|{() =&gt; void scoreRecording(false)}|{retrying}|
|176|Link|{t('common.back')}|"/progress"||
|179|Link|{t('progress.practiceAgain')}|{`/practice/${data.task.id}?question=${data.questionIndex}`}||

## [speaking/apps/web/src/features/progress/DiscussionHistory.tsx](../speaking/apps/web/src/features/progress/DiscussionHistory.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|12|audio|audio|{url}||
|12|Button|{t('speak.playback')}|{()=&gt;void load()}|{busy}|
|12|Button|{t('common.retry')}|{()=&gt;void load()}|{busy}|
|18|summary|{t('discussion.history')}|見元件||

## [speaking/apps/web/src/features/progress/HistoryList.tsx](../speaking/apps/web/src/features/progress/HistoryList.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|17|Link|Link|{`/progress/${item.id}`}||

## [speaking/apps/web/src/features/progress/LearningInsights.tsx](../speaking/apps/web/src/features/progress/LearningInsights.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|26|select|{t('insights.scale')}|{event =&gt; setParams(previous =&gt; { const next = new URLSearchParams(previous); next.set('rubric', event…||
|34|Link|1|{`/progress/${row.firstId}`}||
|34|Link|{row.count}|{`/progress/${row.latestId}`}||
|34|Link|{t('insights.retake')}|{`/practice/${row.taskId}?question=${row.questionIndex}`}||
|34|Button|{t('progress.previous')}|{() =&gt; setPage(page - 1)}|{page === 0}|
|34|Button|{t('progress.next')}|{() =&gt; setPage(page + 1)}|{(page + 1) * 10 &gt;= data.review.length}|

## [speaking/apps/web/src/features/progress/ProgressPage.tsx](../speaking/apps/web/src/features/progress/ProgressPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|40|Link|{i18n.resolvedLanguage === 'en' ? 'Start speaking practice' : i18n.resolvedLanguage === 'vi' ? 'Bắt đầ…|"/practice"||
|44|Button|{t('progress.previous')}|{() =&gt; setSkip(Math.max(0, skip - 20))}|{skip === 0}|
|54|Button|{t('progress.next')}|{() =&gt; setSkip(skip + 20)}|{skip + 20 &gt;= data.total}|

## [speaking/apps/web/src/features/progress/ScoreSummary.tsx](../speaking/apps/web/src/features/progress/ScoreSummary.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|23|summary|{t('cafp.pauseIntervals')}|見元件||

## [speaking/apps/web/src/features/settings/AccountSecurityPage.tsx](../speaking/apps/web/src/features/settings/AccountSecurityPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|44|form|{error && &lt;p role="alert" className="text-sm text-danger"&gt;{error}&lt;/p&gt;}|{event =&gt; void submit(event)}||
|50|Button|{busy ? t('auth.submitting') : t('security.savePassword')}|"submit"|{busy}|
|70|Button|{t('security.refresh')}|{() =&gt; void query.refetch()}|{busy &#124;&#124; query.isFetching}|
|79|Button|{t('security.resolve')}|{() =&gt; { setSelected(row.id); setError(''); setDone(false); }}|{busy}|
|81|Button|{busy ? t('auth.submitting') : t('security.resolve')}|{() =&gt; void resolve(row.id)}|{busy}|
|82|Button|{t('common.cancel')}|{() =&gt; setSelected('')}|{busy}|
|112|form|{user?.role === 'ADMIN' && &lt;label className="flex flex-col gap-2"&gt;&lt;span&gt;{t('security.kind')}&lt;/span&gt;&lt;se…|{event =&gt; void submit(event)}||
|114|select|select|{event =&gt; { setRole(event.target.value as typeof role); setDone(false); setPassword(''); }}|{busy}|
|123|select|{classes.data?.map(row =&gt; &lt;option key={row.id} value={row.id}&gt;{row.name}&lt;/option&gt;)}|{event =&gt; setClassId(event.target.value)}|{busy &#124;&#124; classes.isPending &#124;&#124; classes.isError &#124;&#124; classes.data?.length === 0}|
|129|Button|{busy ? t('auth.submitting') : t('security.createAccount')}|"submit"|{busy &#124;&#124; (role === 'STUDENT' && (!classId &#124;&#124; classes.isPending &#124;&#124; classes.isError))}|

## [speaking/apps/web/src/features/settings/BankActions.tsx](../speaking/apps/web/src/features/settings/BankActions.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|31|select|{banks.map(item =&gt; &lt;option key={item.id} value={item.id}&gt;{[item.schoolName, item.folderName, item.scop…|{event =&gt; { const item = banks.find(row =&gt; row.id === event.target.value); setSelected(event.target.va…|{busy}|
|33|Button|{t('manage.save')}|{() =&gt; void execute('save')}|{busy &#124;&#124; !name.trim()}|
|33|Button|{t('bank.archive')}|{() =&gt; setRemove(true)}|{busy}|
|34|select|{classes.data?.map(item =&gt; &lt;option key={item.id} value={item.id}&gt;{item.name}&lt;/option&gt;)}|{event =&gt; setTarget(event.target.value)}|{busy}|
|34|Button|{t('bank.copy')}|{() =&gt; void execute('copy')}|{busy &#124;&#124; !name.trim()}|

## [speaking/apps/web/src/features/settings/ClassAttemptDetail.tsx](../speaking/apps/web/src/features/settings/ClassAttemptDetail.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|21|audio|audio|{url}||
|21|Button|{t('speak.playback')}|{() =&gt; void load()}|{busy}|
|21|Button|{t('common.retry')}|{() =&gt; void load()}|{busy}|
|28|Button|{t('common.back')}|{onClose}||

## [speaking/apps/web/src/features/settings/ClassCredits.tsx](../speaking/apps/web/src/features/settings/ClassCredits.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|38|form|{title}|{grant}||
|43|input|"number"|{e =&gt; setAmount(e.target.value)}|{busy}|
|46|Button|{copy('確認加值','Confirm top-up','Xác nhận nạp')}|"submit"|{busy &#124;&#124; balance === undefined &#124;&#124; !amount}|

## [speaking/apps/web/src/features/settings/ClassPublications.tsx](../speaking/apps/web/src/features/settings/ClassPublications.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|27|Button|{t('manage.edit')}|{() =&gt; { setExamId(item.examId); setMaxRuns(item.maxRuns); setAdviceLimit(item.snapshot?.adviceLimit ?…||
|28|form|{message && &lt;p role={failed ? 'alert' : 'status'} className="text-sm"&gt;{message}&lt;/p&gt;}|{save}||
|29|select|{t('publication.exam')}|{event =&gt; setExamId(event.target.value)}|{busy}|
|32|select|{t('publication.feedbackLocale')}|{event =&gt; setFeedbackLocale(event.target.value)}|{busy}|
|33|input|"checkbox"|{event =&gt; setActive(event.target.checked)}|{busy}|
|34|Button|{t('publication.save')}|"submit"|{busy &#124;&#124; !examId}|

## [speaking/apps/web/src/features/settings/ClassResultFilters.tsx](../speaking/apps/web/src/features/settings/ClassResultFilters.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|40|select|{label}|{event =&gt; change(key, event.target.value)}||
|43|input|"date"|{event =&gt; change('from', event.target.value)}||
|44|input|"date"|{event =&gt; change('to', event.target.value)}||
|45|input|"search"|{e =&gt; setStudentSearch(e.target.value)}||
|48|select|{copy.mode}|{event =&gt; change('mode', event.target.value)}||
|49|select|select|{event=&gt;change('history',event.target.value)}||
|54|Button|{copy.reset}|{() =&gt; { setStudentSearch(''); setParams(previous =&gt; { const next = new URLSearchParams(previous); cle…||

## [speaking/apps/web/src/features/settings/RecordingReviewPanel.tsx](../speaking/apps/web/src/features/settings/RecordingReviewPanel.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|23|Button|{t('security.refresh')}|{() =&gt; void query.refetch()}|{busy &#124;&#124; query.isFetching}|
|32|Button|{t('recording.refund')}|{() =&gt; void resolve(row.id, true)}|{busy &#124;&#124; (reason[row.id]?.trim().length ?? 0) &lt; 4}|
|32|Button|{t('recording.noRefund')}|{() =&gt; void resolve(row.id, false)}|{busy &#124;&#124; (reason[row.id]?.trim().length ?? 0) &lt; 4}|

## [speaking/apps/web/src/features/settings/SettingsPage.tsx](../speaking/apps/web/src/features/settings/SettingsPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|54|form|{message && ( &lt;p role="status" className="rounded-md bg-brand-lighter px-3 py-2 text-sm te…|{handleSave}||
|72|select|{t('publication.feedbackLocale')}|{event =&gt; setFeedbackLocale(event.target.value as Locale)}||
|88|Button|{saving ? t('auth.submitting') : t('common.save')}|"submit"|{saving &#124;&#124; !user}|

## [speaking/apps/web/src/features/settings/SpeakingCredits.tsx](../speaking/apps/web/src/features/settings/SpeakingCredits.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|74|form|{t('credits.grant')}|{grant}||
|76|select|{teachers.data.map(row =&gt; &lt;option key={row.id} value={row.id}&gt;{row.name} ({row.email})&lt;/option&gt;)}|{event =&gt; { setTeacherId(event.target.value); setAmount(''); setReceipt(undefined); setFaile…|{busy}|
|91|Button|{t('credits.grant')}|"submit"|{busy &#124;&#124; !teacher &#124;&#124; !amount}|

## [speaking/apps/web/src/features/settings/StudentRoster.tsx](../speaking/apps/web/src/features/settings/StudentRoster.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|35|Button|{PORTFOLIO_LABELS[locale].title}|{() =&gt; setPortfolioUser(member.user)}||
|37|summary|{locale === 'en' ? 'More actions' : locale === 'vi' ? 'Thao tác khác' : '更多操作'}|見元件||
|37|Button|{t('security.removeStudent')}|{() =&gt; choose(member, false)}||
|38|Button|{t('security.deleteStudent')}|{() =&gt; choose(member, true)}||

## [speaking/apps/web/src/features/settings/TaskMediaEditor.tsx](../speaking/apps/web/src/features/settings/TaskMediaEditor.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|44|input|"file"|{event =&gt; setChosen(Boolean(event.target.files?.length))}|{busy}|
|45|Button|{busy ? t('common.loading') : copy.upload}|{() =&gt; void upload()}|{busy &#124;&#124; !chosen}|
|48|select|{content.imageUrl && !query.data?.some(asset =&gt; asset.url === content.imageUrl) && &lt;option value={cont…|{event =&gt; onChange({ ...content, imageUrl: event.target.value })}||
|50|select|{Array.from({ length: Math.max(1, questionCount) }, (_, number) =&gt; &lt;option key={number} value={number}…|{event =&gt; setIndex(Number(event.target.value))}||
|50|select|{selected && !query.data?.some(asset =&gt; asset.url === selected) && &lt;option value={selected}&gt;{selected}…|{event =&gt; onChange({ ...content, audio: [...(content.audio ?? []).filter(audio =&gt; audio.index !== inde…||
|52|summary|{copy.title}({query.data?.length})|見元件||
|52|Button|{copy.remove}|{() =&gt; setRemoving(asset)}|{busy}|
|59|summary|{copy.private}|見元件||
|59|textarea|{copy[key]}|{event =&gt; onChange({ ...reference, ...(key === 'points' ? { referencePoints: event.target.value.split(…||

## [speaking/apps/web/src/features/settings/TeachingPage.tsx](../speaking/apps/web/src/features/settings/TeachingPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|101|Link|{row.name}|{`?section=${section === 'overview' ? 'classes' : section}&class=${encodeURIComponent(row.id)}&classTa…||
|107|select|{query.data?.filter(row =&gt; !row.deletedAt).map(row =&gt; &lt;option key={row.id} value={row.id}&gt;{row.name} ·…|{event =&gt; setSelected(event.target.value)}|{!query.data &#124;&#124; query.isError}|
|119|Button|{t('manage.members')}|{() =&gt; setSelected(item.id)}||
|119|Button|{t('manage.edit')}|{() =&gt; { setEditing(item.id); setName(item.name); setTeacherEmail(item.teacher.email); setEmails(item.…||
|120|form|{user?.role === 'ADMIN' && &lt;Field id="class-teacher-email" label={t('security.classTeacherEmail')} typ…|{(event) =&gt; { event.preventDefault(); void mutate(async () =&gt; { const body = { name, emails: emails.sp…||
|123|textarea|textarea|{(event) =&gt; setEmails(event.target.value)}||
|125|Button|{t('manage.save')}|"submit"|{busy}|
|125|Button|{t('common.cancel')}|{() =&gt; { setEditing(undefined); setName(''); setEmails(''); setTeacherEmail(''); }}|{busy}|
|126|Button|{t('manage.remove')}|{() =&gt; { setMessage(''); setFailed(false); setDeleteStep(1); }}|{busy}|
|134|select|{query.data?.map(item =&gt; &lt;option key={item.id} value={item.id}&gt;{item.name}&lt;/option&gt;)}|{event =&gt; setSelected(event.target.value)}|{!query.data &#124;&#124; query.isError}|
|135|form|{message && messageTarget === 'roles' && &lt;p role={failed ? 'alert' : 'status'} className="w-full text-…|{(event) =&gt; { event.preventDefault(); void mutate(async () =&gt; { await api.patch('/teaching/roles', { e…||
|135|select|{['STUDENT', 'TEACHER', 'ADMIN'].map((item) =&gt; &lt;option key={item}&gt;{item}&lt;/option&gt;)}|{(event) =&gt; setRole(event.target.value)}||
|135|Button|{t('manage.save')}|"submit"|{busy}|
|169|Button|{labels[value]}|{() =&gt; setTab(value)}||
|173|Button|{labels.export}|{() =&gt; void download()}||
|178|Button|{t('progress.view')}|{() =&gt; setAttempt(row.id)}||
|179|Button|{t('progress.previous')}|{() =&gt; setPage(page - 1)}|{page === 0}|
|179|Button|{t('progress.next')}|{() =&gt; setPage(page + 1)}|{(page + 1) * 50 &gt;= query.data.total}|
|261|textarea|textarea|{(event) =&gt; onChange(event.target.value)}||
|264|form|form|{(event) =&gt; { event.preventDefault(); setBusy(true); void api.post('/teaching/exams', { name, type: ex…||
|265|select|{(['TOEIC', 'TOEFL', 'IELTS'] as const).map(type =&gt; &lt;option key={type} value={type}&gt;{type}&lt;/option&gt;)}|{event =&gt; setExamType(event.target.value as typeof examType)}|{busy}|
|266|select|{classes.data?.map(item =&gt; &lt;option key={item.id} value={item.id}&gt;{item.name}&lt;/option&gt;)}|{event =&gt; setBankClass(event.target.value)}||
|268|Button|{t('manage.createExam')}|"submit"|{busy &#124;&#124; classes.isPending &#124;&#124; classes.isError &#124;&#124; (actor?.role !== 'ADMIN' && !classes.data?.length)}|
|273|select|{t('manage.tasks')}|{(event) =&gt; selectTask(tasks.data?.find((item) =&gt; item.id === event.target.value) ?? null)}|{busy &#124;&#124; !tasks.isSuccess}|
|273|Button|{t('manage.createTask')}|{() =&gt; selectTask(blankTask(exams.data![0]!.id))}|{busy &#124;&#124; !exams.isSuccess &#124;&#124; !exams.data.length}|
|275|form|form|{(event) =&gt; { event.preventDefault(); void save(); }}||
|276|select|{exams.data?.map((exam) =&gt; &lt;option key={exam.id} value={exam.id}&gt;{[exam.schoolName, exam.folderName, e…|{(event) =&gt; setTask({ ...task, examId: event.target.value })}||
|276|select|{(['IELTS_PART_1', 'IELTS_PART_2'].includes(task.taskType) ? [...AUTHORING_TASK_TYPES, task.taskType] …|{(event) =&gt; selectType(event.target.value as Task['taskType'])}|{busy}|
|285|textarea|textarea|{event =&gt; setTask({ ...task, aiSettings: { adviceLimit: 3, scoreLimit: 1, advicePrompt: '', scorePromp…||
|286|textarea|textarea|{event =&gt; setTask({ ...task, aiSettings: { adviceLimit: 3, scoreLimit: 1, advicePrompt: '', scorePromp…||
|297|summary|{t('manage.hints')}|見元件||
|298|Button|{t('manage.save')}|"submit"|{busy}|

## [speaking/apps/web/src/features/speaking/DynamicDiscussion.tsx](../speaking/apps/web/src/features/speaking/DynamicDiscussion.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|76|Button|{t('discussion.open')}|{() =&gt; void action(opening)}|{busy &#124;&#124; recorder.syncing}|
|77|Button|{t('discussion.listen')}|{() =&gt; void action(play)}|{busy &#124;&#124; playing &#124;&#124; recorder.status === 'recording' &#124;&#124; (exam && last.playCount &gt; 0)}|
|77|Button|{t('discussion.respond')}|{() =&gt; void action(respond)}|{busy &#124;&#124; playing &#124;&#124; recorder.status === 'recording' &#124;&#124; recorder.syncing &#124;&#124; (exam && last.playCount ===…|
|78|Button|{t(last.status === 'failed' ? 'discussion.retry' : 'discussion.next')}|{() =&gt; void action(next)}|{busy &#124;&#124; playing &#124;&#124; recorder.syncing &#124;&#124; (recorder.status === 'recording' && recorder.elapsed*1000-last…|
|79|Button|{t('discussion.useBackup')}|{() =&gt; void action(backup)}|{busy}|
|81|summary|{t('discussion.history')}|見元件||

## [speaking/apps/web/src/features/speaking/LearningMaterials.tsx](../speaking/apps/web/src/features/speaking/LearningMaterials.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|13|audio|{t('material.audio')}|{url}||
|13|Button|{t(busy ? 'common.loading' : 'material.play')}|{() =&gt; { setBusy(true); setError(false); void api.blob(path).then(blob =&gt; setUrl(URL.createObjectURL(b…|{busy}|
|55|textarea|textarea|{e =&gt; setValue({ ...value, exampleZh: e.target.value })}||
|57|textarea|textarea|{e =&gt; setValue({ ...value, explanations: value.explanations.map((r, j) =&gt; j === i ? { ...r, sentence: …||
|57|textarea|textarea|{e =&gt; setValue({ ...value, explanations: value.explanations.map((r, j) =&gt; j === i ? { ...r, explanatio…||
|57|Button|{t('material.remove')}|{() =&gt; setValue({ ...value, explanations: value.explanations.filter((_, j) =&gt; j !== i) })}||
|58|Button|{t('material.add')}|{() =&gt; setValue({ ...value, explanations: [...value.explanations, { sentence: '', explanation: '' }] })}|{value.explanations.length &gt;= 100}|
|58|Button|{t('material.save')}|{() =&gt; void persist()}||
|59|input|"file"|{e =&gt; { void upload(e.target.files?.[0]); e.target.value = ''; }}||
|60|Button|{t('material.removeAudio')}|{() =&gt; void persist(true)}||
|63|Button|{t('material.reload')}|{() =&gt; void load()}|{busy &#124;&#124; loading}|

## [speaking/apps/web/src/features/speaking/QuestionAudioBar.tsx](../speaking/apps/web/src/features/speaking/QuestionAudioBar.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|52|button|{t('speak.questionAudio')}|{() =&gt; void play()}|{(!text && !audioUrl) &#124;&#124; exhausted &#124;&#124; disabled &#124;&#124; starting &#124;&#124; audio.speaking}|
|69|Button|{t('recording.stopAudio')}|{() =&gt; { audio.stop(); wasPlaying.current = false; onPlaybackEnd?.(); }}|{starting}|

## [speaking/apps/web/src/features/speaking/RecordingControls.tsx](../speaking/apps/web/src/features/speaking/RecordingControls.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|18|summary|{t('history.storageTitle')}|見元件||

## [speaking/apps/web/src/features/speaking/SpeakingPage.tsx](../speaking/apps/web/src/features/speaking/SpeakingPage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|393|Button|{submitting ? t('speak.submitting') : submitError &#124;&#124; recorder.error ? t('recording.retryUpload') : t('…|{handleSubmit}|{!answered &#124;&#124; submitting &#124;&#124; recorder.syncing &#124;&#124; submitted}|
|400|Button|{recording.status === 'FAILED' ? t('credit.retryScore') : t('assessment.submit')}|{() =&gt; void requestScore()}|{submitting &#124;&#124; recorder.syncing}|
|452|RecordButton|RecordButton|{handleRecord}|{ showPrepare &#124;&#124; questionPending &#124;&#124; submitting &#124;&#124; recorder.syncing &#124;&#124; ['requesting'…|
|505|summary|{t('speak.segments')}|見元件||
|528|RecordButton|RecordButton|{handleRecord}|{ showPrepare &#124;&#124; questionPending &#124;&#124; submitting &#124;&#124; recorder.syncing &#124;&#124; ['requesting','…|
|540|audio|audio|{recorder.url}||
|542|Button|{t('speak.rerecord')}|{() =&gt; { recorder.reset(); setRecording(null); …|{submitting &#124;&#124; recorder.syncing &#124;&#124; recorder.quota?.remaining === 0 &#124;&#124; (!submitted && recorder.run?.sta…|
|693|form|{limitMessage && &lt;p role="status" className="text-sm text-ink-soft"&gt;{limitMessage}&lt;/p&gt;}|{event =&gt; { event.preventDefault(); setLimitBusy(true); setLimitMessage(''); void api.patch(`/recordin…||
|694|input|"number"|{event =&gt; setConfiguredLimit(Number(event.target.value))}||
|695|Button|{t('recording.saveLimit')}|"submit"|{limitBusy}|
|700|Link|{t('common.back')}|"/practice"||

## [speaking/apps/web/src/features/speaking/TaskContent.tsx](../speaking/apps/web/src/features/speaking/TaskContent.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|148|button|{number}|{() =&gt; onSelectIndex?.(number - 1)}|{selectionDisabled &#124;&#124; examMode &#124;&#124; !sentence &#124;&#124; sentence.pending}|
|196|textarea|{t('speak.notesPlaceholder')}|{(event) =&gt; onNotesChange?.(event.target.value)}||
|254|button|{item.no}|{() =&gt; onSelectIndex?.(index)}|{selectionDisabled &#124;&#124; item.pending}|

## [speaking/apps/web/src/features/speaking/TaskImage.tsx](../speaking/apps/web/src/features/speaking/TaskImage.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|18|Button|{t('common.retry')}|{() =&gt; setRevision(value =&gt; value + 1)}||

## [speaking/apps/web/src/features/speaking/useQuestionAudio.tsx](../speaking/apps/web/src/features/speaking/useQuestionAudio.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|148|span|{label}|{onClick}||

## [speaking/packages/ui/src/components/AdaptivePractice.tsx](../speaking/packages/ui/src/components/AdaptivePractice.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|141|summary|AI 建議 / Suggestions {i + 1}|見元件||
|209|button|{t('匯出完整歷程（HTML）', 'Export full history (HTML)', 'Xuất quá trình (HTML)')}|{()=&gt;download(title+'.html',makeReport(),'text/html;charset=utf-8')}||
|216|button|JSON|{() =&gt; download( title + '.json', JSON.stringify({ title, learner: r…||
|229|button|{PORTFOLIO_LABELS[lang].load}|{()=&gt;setPreview(!preview)}||
|230|button|{PORTFOLIO_LABELS[lang].print}|{()=&gt;frame.current?.contentWindow?.print()}||
|292|summary|{label(i, p.count, t)}· {new Date(e.date).toLocaleString()}· {e.level}· {score(e.overall)}{e.overall !…|見元件||
|398|button|{recording ? t('停止錄音', 'Stop', 'Dừng') : t('開始錄音', 'Record', 'Ghi âm')}|{() =&gt; (recording ? rec.current?.stop() : void start())}|{waiting}|
|406|audio|audio|{url}||
|488|button|{t('重新載入', 'Reload', 'Tải lại')}|{() =&gt; void run()}||
|497|summary|{t('建立前測、練習與後測', 'Create a learning sequence', 'Tạo chuỗi bài học')}|見元件||
|500|form|{Array.from({ length: n + 2 }, (_, i) =&gt; ( &lt;div style={pad} key={i === n + 1 ? 'post…|{(ev) =&gt; { ev.preventDefault(); const f = new FormData(ev.currentT…||
|517|select|"room"|見元件||
|527|input|"title"|見元件||
|531|input|"number"|{(e) =&gt; setN(Math.max(1, Math.min(50, Math.floor(Number(e.target.value)))))}||
|544|textarea|{'p' + i}|見元件||
|551|input|{i + 'h' + j}|見元件||
|556|button|{t('發布給全班', 'Publish to class', 'Giao cho cả lớp')}|"submit"||
|566|select|{t('活動', 'Sequence', 'Bài tập')}|{(e) =&gt; { clear(); choose(e.target.value); }}||
|583|summary|{t('查看題目與提示', 'View tasks and hints', 'Xem đề và gợi ý')}|見元件||
|621|button|💡 {i + 1}|{() =&gt; act('hint', i)}||
|633|textarea|{t('英文作答', 'Your answer', 'Bài làm')}|{(e) =&gt; write(e.target.value)}||
|644|button|{t('AI 建議', 'AI suggestions', 'Gợi ý AI')}{r?.advice.length ?? 0}/3|{() =&gt; act('advice')}|{(speaking ? !audio : !answer.trim()) &#124;&#124; (r?.advice.length ?? 0) &gt;= 3}|
|652|button|{t('交卷並批改', 'Submit for feedback', 'Nộp bài để chấm')}|{() =&gt; act('submit')}|{speaking ? !audio : !answer.trim()}|

## [speaking/packages/ui/src/components/AppShell.tsx](../speaking/packages/ui/src/components/AppShell.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|84|a|{labels.skip}|"#speaking-main"||
|87|button|{mobileNavOpen ? &lt;CloseIcon size={20} /&gt; : &lt;MenuIcon size={22} strokeWidth={2} /&gt;}|{openDrawer}||
|98|a|"AIEnglishWise · Speaking"|"/speaking/"||
|111|select|{languageLabel}|{e =&gt; onLocaleChange(e.target.value as Locale)}||
|129|dialog|{labels.main}|{event =&gt; { if (event.target !== event.currentTarget) return; const bounds = e…||
|140|button|{labels.close}|{closeDrawer}||
|142|nav|{labels.main}|{(event) =&gt; { if ((event.target as HTMLElement).closest('a')) closeDrawer(); …||

## [speaking/packages/ui/src/components/AudioPlayer.tsx](../speaking/packages/ui/src/components/AudioPlayer.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|55|button|{playing ? '暫停' : '播放'}|{toggle}|{!src}|
|69|input|"播放進度"|{(event) =&gt; { const next = Number(event.target.value); if (audioRef.current) audio…|{!src}|
|89|button|{muted ? '取消靜音' : '靜音'}|{() =&gt; setMuted((value) =&gt; !value)}||
|104|audio|audio|{src ?? undefined}||

## [speaking/packages/ui/src/components/ConfirmDialog.tsx](../speaking/packages/ui/src/components/ConfirmDialog.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|18|Button|{cancelLabel}|{onCancel}|{busy}|
|32|Button|{confirmLabel}|{onConfirm}|{busy}|

## [speaking/packages/ui/src/components/Field.tsx](../speaking/packages/ui/src/components/Field.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|40|input|{type}|{onChange}|{disabled}|

## [speaking/packages/ui/src/components/HintStack.tsx](../speaking/packages/ui/src/components/HintStack.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|45|button|{label}|{() =&gt; onSelectHint(index)}||
|65|button|{adviceLabel}|{onAdvice}|{!adviceEnabled}|
|80|button|{scoreLabel}|{onScore}|{!scoreEnabled}|
|128|button|{tab.label}|{() =&gt; onTabChange(tab.key)}||

## [speaking/packages/ui/src/components/LanguageSwitcher.tsx](../speaking/packages/ui/src/components/LanguageSwitcher.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|64|button|{`${languageLabel}: ${labels[locale]}`}|{() =&gt; { lastOnOpen.current = false; setOpen(value =&gt; !value); }}||
|112|button|{item === locale && &lt;CheckIcon size={16} /&gt;}|{() =&gt; select(item)}||

## [speaking/packages/ui/src/components/ModeSplit.tsx](../speaking/packages/ui/src/components/ModeSplit.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|35|button|{item.label}|{() =&gt; setSide(item.key)}|{disabled}|

## [speaking/packages/ui/src/components/PlatformNavigation.tsx](../speaking/packages/ui/src/components/PlatformNavigation.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|79|button|{destination}{busy && &lt;DelayedStatus&gt;…&lt;/DelayedStatus&gt;}|{() =&gt; void switchPlatform()}|{busy}|
|82|a|{locale === 'en' ? 'Switch failed. Sign in' : locale === 'vi' ? 'Không thể chuyển. Đăng nhập' : '切換失敗，…|{writing ? '/speaking/writing/login' : '/speaking/login'}||

## [speaking/packages/ui/src/components/PortfolioExport.tsx](../speaking/packages/ui/src/components/PortfolioExport.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|22|summary|{t.title}|見元件||
|23|form|form|{event =&gt; { event.preventDefault(); void preview(); }}||
|24|input|"date"|{event =&gt; change(setFrom, event.target.value)}||
|25|input|"date"|{event =&gt; change(setTo, event.target.value)}||
|26|select|{t.scope}|{event =&gt; change(setMode, event.target.value)}||
|27|select|{locale === 'zh-TW' ? '試卷' : locale === 'vi' ? 'Đề thi' : 'Assessment'}|{event =&gt; change(setExamId, event.target.value)}||
|28|button|{busy ? '…' : t.load}|"submit"|{busy}|
|32|button|{t.print}|{() =&gt; { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }}|{!ready &#124;&#124; busy}|

## [speaking/packages/ui/src/components/RecordButton.tsx](../speaking/packages/ui/src/components/RecordButton.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|32|button|{label ?? (recording ? '錄音中' : '錄音')}|{onClick}|{disabled}|
|60|button|{recording ? '停止錄音' : '開始錄音'}|{onClick}|{disabled}|

## [speaking/packages/ui/src/components/StaffOverview.tsx](../speaking/packages/ui/src/components/StaffOverview.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|90|button|{pending ? t('更新中', 'Updating', 'Đang tải') : t('更新資料', 'Refresh', 'Cập nhật')}|{() =&gt; { reload((v) =&gt; v + 1); refresh?.(); }}|{pending}|
|277|button|{d.date + ' ' + title + ' ' + d.total + ' ' + complete + ' ' + d.done}|{() =&gt; select(d.date)}||
|320|button|"button"|{() =&gt; go(path)}||
|386|button|›|{() =&gt; go(key)}||
|393|button|{t('管理適性活動與歷程', 'Manage learning histories', 'Quản lý quá trình')}→|{() =&gt; go(publication)}||
|418|button|{t('管理考卷與題庫', 'Manage assessments', 'Quản lý bài thi')}→|{() =&gt; go(writing ? 'exams' : 'tasks')}||
|445|button|"button"|{() =&gt; go(target)}||

## [speaking/packages/ui/src/components/TranscriptPanel.tsx](../speaking/packages/ui/src/components/TranscriptPanel.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|24|button|{title}|{() =&gt; setOpen((value) =&gt; !value)}||

## [speaking/packages/ui/src/components/states.tsx](../speaking/packages/ui/src/components/states.tsx)

|行|控制項|標示或綁定值|事件或目的地|停用條件|
|---:|---|---|---|---|
|47|Button|{retryLabel}|{onRetry}||

## [靜態首頁](../client/public/home/index.html)

不含腳本動態產生的選項。

|行|控制項|標示|分頁、連結或 ID|
|---:|---|---|---|
|63|select|繁體中文EnglishTiếng Việt|preview-language|
|66|button|AIEnglishWise AI 英文口說與寫作練習平台|home|
|77|button|8 大口說|speaking|
|77|button|七大寫作|writing|
|77|button|中文寫作|chinese|
|77|button|核心理念|pedagogy|
|77|button|首頁總覽|home|
|77|button|學習軌跡與 CEFR|analytics|
|77|button|各級教師方案|teachers|
|77|button|研發團隊與試用|contact|
|77|button|學習報告範例|openReportBtnTop|
|90|button|口說平台||
|90|button|寫作平台||
|93|button|01 / Speaking 進入分頁 → 8 大口說題型 多益・托福・雅思改編，含朗讀、圖片、60秒|speaking|
|104|button|02 / Writing 進入分頁 → 英文寫作題型 涵蓋單選題、照片描述、圖表描述、Email、學|writing|
|115|button|03 / Pedagogy 進入分頁 → AI 鷹架 × 診斷 融合 EAP・ESP・ESAP 動態|pedagogy|
|126|button|04 / Analytics 進入分頁 → 學習軌跡 × CEFR 紀錄完整學習歷程、CAFP 弱點|analytics|
|137|button|05 / Schools 進入分頁 → 各級教師合作方案 國小、國中、高中、大學英語課程導入建議，以|teachers|
|148|button|06 / Contact 進入分頁 → 研發團隊與試用洽詢 開發團隊介紹、聯絡窗口信箱，以及線上快速|contact|
|163|button|研發團隊與試用 →|contact|
|246|button|口說 AI 引擎（8 大題型）|modeSpeakingBtn|
|249|button|寫作 AI 引擎（7 大題型）|modeWritingBtn|
|279|button|模擬計時|wbTimerToggleBtn|
|282|button|wbTimerResetBtn|wbTimerResetBtn|
|296|button|4 題組||
|297|button|5 題組||
|298|button|6 題組||
|339|button|L1 概念啟動||
|340|button|L2 句構與轉折詞||
|341|button|L3 高分語用對照||
|363|textarea|wbStudentInput|wbStudentInput|
|373|button|執行口說 AI 即時評測|runLiveEvalBtn|
|511|button|L1 審題與架構||
|512|button|L2 句型與銜接詞||
|513|button|L3 高分修訂要點||
|545|textarea|wLiveInput|wLiveInput|
|554|button|執行寫作 AI 即時診斷|runWritingEvalBtn|
|591|button|檢視完整個人學習報告樣張|openReportBtnAnalytics|
|604|button|國小高年級示範班||
|605|button|國中雙語示範班||
|606|button|高中英文專題班||
|607|button|大學 EAP/ESP 示範班||
|659|input|simSliderC|simSliderC|
|667|input|simSliderA|simSliderA|
|675|input|simSliderF|simSliderF|
|683|input|simSliderP|simSliderP|
|739|button|Elementary School 國小英語教師 朗讀發音・照片描述與單選基礎||
|744|button|Junior High School 國中英語教師 生活問答・照片造句與段落寫作||
|749|button|Senior High School 高中英語教師 60秒觀點・圖表描述・長篇作文||
|754|button|University (EAP / ESP / ESAP) 大學英語教師 雙向思辨・Email・學術||
|777|button|申請免費教師試用||
|793|button|洽詢班級／科系授權報價||
|809|button|洽詢全校合作與客製專案||
|887|button|複製||
|890|a|寫信|mailto:cchlin09@nkust.edu.tw?subject=%5BAIEnglishWise%5D%20%E8%8B%B1%E8%AA%9E%E6%95%99%E5%B8%AB%E5%B9%B3%E5%8F%B0%E8%A9%A6%E7%94%A8%E8%88%87%E5%90%88%E4%BD%9C%E6%B4%BD%E8%A9%A2|
|905|button|複製||
|908|a|寫信|mailto:chihchungnkust@gmail.com?subject=%5BAIEnglishWise%5D%20%E8%8B%B1%E8%AA%9E%E6%95%99%E5%B8%AB%E5%B9%B3%E5%8F%B0%E8%A9%A6%E7%94%A8%E8%88%87%E5%90%88%E4%BD%9C%E6%B4%BD%E8%A9%A2|
|931|input|例如：陳雅婷 英語科召集人|inqName|
|935|input|例如：市立仁愛國中／國立〇〇大學語言中心|inqSchool|
|939|select|國小英語（Elementary） 國中英語（Junior High） 高中職英語（Senior Hi|inqStage|
|948|select|免費教師試用帳號申請 班級／科系授權採購報價洽詢 全校導入／客製化題庫與產學合作洽詢 教師增能研習講|inqType|
|961|input|||
|964|input|||
|967|input|||
|970|input|||
|977|textarea|例如：預計下學期 2 個班約 70 位學生使用，希望了解試用帳號開通與學校採購報價單...|inqNote|
|984|button|複製信件全文|copyInquiryDraftBtn|
|992|a|一鍵開啟郵件寄送洽詢（同步致林智忠老師與田哲嘉助理）|mailto:cchlin09@nkust.edu.tw,chihchungnkust@gmail.com|
|1003|button|進入 Writing 平台||
|1003|button|提示 1||
|1003|button|提示 2||
|1003|button|提示 3||
|1003|button|AI 建議||
|1003|button|AI 評分||
|1003|textarea|請在此試寫中文。離開或重新整理後不保留。|chinese-draft|
|1027|button|關閉視窗|closeReportModalBtn|
|1110|button|立即洽詢免費試用|modalGoInquiryBtn|
|2483|button|關閉 / Close||
|2483|a|Speaking口說登入 ↗|/speaking/login|
|2483|a|Writing英文／中文寫作登入 ↗|/speaking/writing/login|
