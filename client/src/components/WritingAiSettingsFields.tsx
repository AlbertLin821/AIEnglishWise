import { useState } from 'react';

import { type WritingAiSettings } from '../utils/writingAiSettings';

/*
 * AI feedback settings of a Writing exam (the third section of the exam form).
 * One column of fields; each explanation is a help line under its field, and the optional
 * prompts sit in a collapsed "進階設定" that opens by itself when one of them is filled in.
 */
export default function WritingAiSettingsFields({ value, practice, hideHeading = false, onChange }: {
  value: WritingAiSettings;
  practice: boolean;
  hideHeading?: boolean;
  onChange: (settings: WritingAiSettings) => void;
}) {
  // Practice sets give 0 to 2 AI advice rounds for the whole set; pre/post tests give none.
  const rounds = practice ? Math.min(2, Math.max(0, Number.isInteger(value.revisionLimit) ? value.revisionLimit : 1)) : 0;
  const setTopic = (index: number, topic: WritingAiSettings['revisionTopics'][number]) => {
    const revisionTopics = [...(value.revisionTopics ?? ['both', 'both', 'both'])];
    revisionTopics[index] = topic;
    onChange({ ...value, revisionTopics });
  };
  const [advancedOpen] = useState(() => Boolean(
    value.scorePrompt?.trim() || value.chineseScorePrompt?.trim() || value.chineseRevisionPrompts?.some((text) => text?.trim()),
  ));
  return <fieldset className="exam-ai">
    <legend className={hideHeading ? 'exam-setup-sr-only' : 'staff-form__title'}>AI 回饋設定</legend>
    {!hideHeading && <p className="exam-ai__note">學生開始練習時會保存設定，之後修改不影響已開始的練習。</p>}
    {practice ? <>
      <p className="exam-ai__note">第 1 題是前測，不提供輔助與 AI 建議。英文練習依內容發展與任務達成、組織與連貫性、語言複雜度、語言準確度、語用適切性五個向度評分。每題可按一次「AI 評分與回饋」。</p>
      <p className="exam-ai__note">下一題的「懂你的 AI 小老師」會說明上一題的表現。各向度 1 至 3 分顯示「需要輔助」，提供寫法與例句。4 分顯示「獨立完成」，提供一個進階目標。{' '}
        <a className="staff-link" href="/efl-toolkit/index.html" target="_blank" rel="noopener noreferrer">試算寫作五向度（另開視窗）</a>
      </p>
      <div className="staff-form__row">
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="ai-corpus-enabled">
            <input id="ai-corpus-enabled" type="checkbox" checked={value.corpusEnabled !== false} aria-describedby="ai-corpus-help"
              onChange={(event) => onChange({ ...value, corpusEnabled: event.target.checked })} /> 練習時提供語料庫查詢
          </label>
          <p className="staff-field__help" id="ai-corpus-help">學生可以查你和同班老師語料庫裡的例句與搭配詞。前測不提供。關閉後只影響重新發布後才開始的作答。</p>
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="ai-revision-limit">AI 建議次數</label>
          <select id="ai-revision-limit" className="staff-input" aria-describedby="ai-revision-limit-help" value={rounds}
            onChange={(event) => onChange({ ...value, revisionLimit: Number(event.target.value) })}>
            {[0, 1, 2].map((n) => <option key={n} value={n}>{n} 次{n === 0 ? '（不提供 AI 建議）' : ''}</option>)}
          </select>
          <p className="staff-field__help" id="ai-revision-limit-help">整份練習卷可使用的次數，前測不提供。</p>
        </div>
      </div>
      {Array.from({ length: rounds }, (_, index) => <div className="staff-field exam-ai__round" key={index}>
        <label className="staff-field__label" htmlFor={`ai-revision-topic-${index}`}>第 {index + 1} 次建議重點</label>
        <select id={`ai-revision-topic-${index}`} className="staff-input" aria-describedby={`ai-topic-help-${index}`}
          value={value.revisionTopics?.[index] ?? (value.revisionPrompts[index]?.trim() ? 'custom' : 'both')}
          onChange={(event) => setTopic(index, event.target.value as WritingAiSettings['revisionTopics'][number])}>
          <option value="grammar">文法</option>
          <option value="structure">內容</option>
          <option value="both">文法＋內容</option>
          <option value="custom">自行撰寫重點</option>
        </select>
        <textarea id={`ai-revision-prompt-${index}`} aria-label={`第 ${index + 1} 次建議重點補充`} className="staff-input" rows={3} maxLength={12000}
          placeholder="選填：例如「請著重過去式和主詞動詞一致」或「請檢查是否回答了題目的每個問題」"
          value={value.revisionPrompts[index] ?? ''} onChange={(event) => {
            const revisionPrompts = [...value.revisionPrompts];
            revisionPrompts[index] = event.target.value;
            onChange({ ...value, revisionPrompts });
          }} />
        <p className="staff-field__help" id={`ai-topic-help-${index}`}>選擇這次 AI 建議要看文法、內容，或兩者一起；下方可以再補充這次的重點。</p>
      </div>)}
    </> : (
      <p className="exam-ai__note">英文寫作依 A 內容發展、B 語言複雜度、C 語言準確度、D 語用適切性評量，各 0 至 5 分，合計 20 分。前後測不提供提示和 AI 建議，交卷後依各題配分換算成績。</p>
    )}
    <div className="staff-field">
      <label className="staff-field__label" htmlFor="ai-feedback-language">評語語言</label>
      <select id="ai-feedback-language" className="staff-input" aria-describedby="ai-language-help" value={value.feedbackLanguagePolicy === 'student' ? 'student' : value.feedbackLanguage}
        onChange={(event) => onChange(event.target.value === 'student' ? { ...value, feedbackLanguagePolicy: 'student' } : { ...value, feedbackLanguagePolicy: 'teacher', feedbackLanguage: event.target.value as WritingAiSettings['feedbackLanguage'] })}>
        <option value="student">依學生回饋語言偏好</option>
        <option value="en-zh">英文＋繁體中文</option>
        <option value="en-vi">英文＋越南語</option>
        <option value="zh-TW">繁體中文</option>
        <option value="en">English</option>
        <option value="vi">Tiếng Việt</option>
      </select>
      <p className="staff-field__help" id="ai-language-help">
        {practice
          ? 'AI 評語使用的語言。'
          : 'AI 評語使用的語言。整份考卷交卷後評分一次，首次成功取得建議或批改時使用 1 點寫作點數。'}
      </p>
    </div>
    <details className="staff-collapse" open={advancedOpen}>
      <summary>進階設定</summary>
      <div className="staff-collapse__body">
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="ai-score-prompt">評分補充事項</label>
          <textarea id="ai-score-prompt" className="staff-input" rows={4} maxLength={12000} aria-describedby="ai-score-prompt-help"
            placeholder="選填"
            value={value.scorePrompt} onChange={(event) => onChange({ ...value, scorePrompt: event.target.value })} />
          <p className="staff-field__help" id="ai-score-prompt-help">可補充交卷後批改的教學重點。題目、學生文章、輸出語言與格式由系統處理。</p>
        </div>
        <div className="exam-ai__group" role="group" aria-labelledby="chinese-ai-title">
          <h3 className="exam-ai__group-title" id="chinese-ai-title">中文寫作專用設定</h3>
          <p className="exam-ai__note">中文寫作使用獨立規準，建議與評分以繁體中文回覆，建議次數與上方共用。</p>
          {Array.from({ length: rounds }, (_, index) => <div className="staff-field" key={index}>
            <label className="staff-field__label" htmlFor={`chinese-ai-revision-${index}`}>中文第 {index + 1} 次 AI 建議重點</label>
            <textarea id={`chinese-ai-revision-${index}`} className="staff-input" rows={4} maxLength={12000}
              placeholder="例：檢查段落銜接，指出論述不足之處，提供中文修改例句。"
              value={value.chineseRevisionPrompts?.[index] ?? ''} onChange={event => {
                const prompts = [...(value.chineseRevisionPrompts ?? [])];
                prompts[index] = event.target.value;
                onChange({ ...value, chineseRevisionPrompts: Array.from({ length: prompts.length }, (_, i) => prompts[i] ?? '') });
              }} />
          </div>)}
          <div className="staff-field">
            <label className="staff-field__label" htmlFor="chinese-ai-score-prompt">中文評分補充事項</label>
            <textarea id="chinese-ai-score-prompt" className="staff-input" rows={4} maxLength={12000}
              placeholder="例：著重切題程度、內容發展、組織連貫、詞語運用、句法與標點。"
              value={value.chineseScorePrompt ?? ''} onChange={event => onChange({ ...value, chineseScorePrompt: event.target.value })} />
          </div>
        </div>
      </div>
    </details>
  </fieldset>;
}
