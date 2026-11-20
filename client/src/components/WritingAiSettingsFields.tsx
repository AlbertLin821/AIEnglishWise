import type React from 'react';

import { type WritingAiSettings } from '../utils/writingAiSettings';

export function Help({ id, children }: { id: string; children: React.ReactNode }) {
  return <span className="writing-ai-help">
    <button type="button" className="writing-ai-help__button" aria-label="顯示說明" aria-describedby={id}>?</button>
    <span id={id} role="tooltip" className="writing-ai-help__tooltip">{children}</span>
  </span>;
}

export default function WritingAiSettingsFields({ value, practice, hideHeading = false, onChange }: {
  value: WritingAiSettings;
  practice: boolean;
  hideHeading?: boolean;
  onChange: (settings: WritingAiSettings) => void;
}) {
  return <fieldset className="form-group writing-ai-settings">
    <legend className={hideHeading ? 'exam-setup-sr-only' : 'form-label'}>AI 回饋設定 {!hideHeading && <Help id="ai-settings-help">學生開始練習時會保存設定；之後修改不影響已開始的練習。</Help>}</legend>
    <div className="writing-ai-settings__label"><label className="form-label" htmlFor="ai-feedback-language">語言</label><Help id="ai-language-help">選擇語言即可；只需填教學重點，題目、學生文章、輸出語言與必要格式由系統處理。</Help></div>
    <select id="ai-feedback-language" className="form-input" value={value.feedbackLanguagePolicy === 'student' ? 'student' : value.feedbackLanguage}
      onChange={(event) => onChange(event.target.value === 'student' ? { ...value, feedbackLanguagePolicy: 'student' } : { ...value, feedbackLanguagePolicy: 'teacher', feedbackLanguage: event.target.value as WritingAiSettings['feedbackLanguage'] })}>
      <option value="student">依學生回饋語言偏好</option>
      <option value="en-zh">英文＋繁體中文</option>
      <option value="en-vi">英文＋越南語</option>
      <option value="zh-TW">繁體中文</option>
      <option value="en">English</option>
      <option value="vi">Tiếng Việt</option>
    </select>
    {practice && <>
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-revision-limit">AI 建議次數</label><Help id="ai-revision-limit-help">輸入每位學生每題可使用的 AI 建議次數（1～99 次）。每次建議可選不同主題。</Help></div>
      <input id="ai-revision-limit" className="form-input" type="number" min={1} max={99} step={1} required
        value={value.revisionLimit}
        onChange={(event) => onChange({ ...value, revisionLimit: event.target.value === '' ? 0 : Number(event.target.value) })} />
      {Array.from({ length: Math.min(99, Math.max(0, Number.isInteger(value.revisionLimit) ? value.revisionLimit : 0)) }, (_, index) => <div className="mt-md" key={index}>
        <div className="writing-ai-settings__label"><label className="form-label" htmlFor={`ai-revision-topic-${index}`}>第 {index + 1} 次建議主題</label><Help id={`ai-topic-help-${index}`}>選擇本次建議的主要方向；下方可另外填寫這一次專屬的 Prompt。後續建議會參考前一次文章與回饋。</Help></div>
        <select id={`ai-revision-topic-${index}`} className="form-input"
          value={value.revisionTopics?.[index] ?? (value.revisionPrompts[index]?.trim() ? 'custom' : 'both')}
          onChange={(event) => {
            const revisionTopics = [...(value.revisionTopics ?? ['both', 'both', 'both'])];
            revisionTopics[index] = event.target.value as WritingAiSettings['revisionTopics'][number];
            onChange({ ...value, revisionTopics });
          }}>
          <option value="grammar">單字與文法</option>
          <option value="structure">結構與概念呈現</option>
          <option value="both">單字文法＋結構概念</option>
          <option value="custom">自行撰寫 Prompt</option>
        </select>
        <div className="writing-ai-settings__label mt-sm"><label className="form-label" htmlFor={`ai-revision-prompt-${index}`}>第 {index + 1} 次建議 Prompt</label><Help id={`ai-prompt-help-${index}`}>每次建議都可填不同指令。留空使用所選主題的預設指令；填入後會加入本次建議。若主題選「自行撰寫 Prompt」，則以此欄內容為主要指令。</Help></div>
        <textarea id={`ai-revision-prompt-${index}`} className="form-input" rows={5} maxLength={12000}
          placeholder="選填：輸入這一次的建議重點"
          value={value.revisionPrompts[index] ?? ''} onChange={(event) => {
            const revisionPrompts = [...value.revisionPrompts];
            revisionPrompts[index] = event.target.value;
            onChange({ ...value, revisionPrompts });
          }} />
      </div>)}
    </>}
    {practice && <>
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-score-limit">AI 評分次數</label><Help id="ai-score-limit-help">輸入每位學生每題可使用的 AI 評分次數（1～99 次），可獨立於建議次數設定。</Help></div>
      <input id="ai-score-limit" className="form-input" type="number" min={1} max={99} step={1} required
        value={value.scoreLimit ?? 1}
        onChange={(event) => onChange({ ...value, scoreLimit: event.target.value === '' ? 0 : Number(event.target.value) })} />
    </>}
    <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-score-prompt">評分補充事項</label><Help id="ai-score-prompt-help">選填。可補充評分時的教學重點；系統會保留既有評分尺度、評分欄位及所選語言。此設定適用於每次 AI 評分。</Help></div>
    <textarea id="ai-score-prompt" className="form-input" rows={4} maxLength={12000}
      placeholder="選填"
      value={value.scorePrompt} onChange={(event) => onChange({ ...value, scorePrompt: event.target.value })} />
  </fieldset>;
}
