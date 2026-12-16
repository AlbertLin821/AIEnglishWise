import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { CircleHelp } from 'lucide-react';

import { type WritingAiSettings } from '../utils/writingAiSettings';

export function Help({ id, children }: { id: string; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open || !button.current || !tip.current) return;
    const anchor = button.current;
    const bubble = tip.current;
    const stop = autoUpdate(anchor, bubble, async () => {
      const { x, y } = await computePosition(anchor, bubble, {
        placement: 'top-start', middleware: [offset(4), flip(), shift({ padding: 10 })],
      });
      Object.assign(bubble.style, { left: x + 'px', top: y + 'px' });
    });
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
    };
    document.addEventListener('keydown', dismiss, true);
    return () => {
      stop();
      document.removeEventListener('keydown', dismiss, true);
    };
  }, [open]);
  return <span className="writing-ai-help" onMouseLeave={() => setOpen(false)}>
    <button ref={button} type="button" className="writing-ai-help__button" aria-label="顯示說明" aria-describedby={id}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setOpen(true); }}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) setOpen(true); }}
      onClick={e => { e.currentTarget.focus({ preventScroll: true }); setOpen(true); }}
      onBlur={() => setOpen(false)}>
      <CircleHelp size={18} aria-hidden="true" />
    </button>
    <span ref={tip} hidden={!open} id={id} role="tooltip" className="writing-ai-help__tooltip">{children}</span>
  </span>;
}

export default function WritingAiSettingsFields({ value, practice, hideHeading = false, onChange }: {
  value: WritingAiSettings;
  practice: boolean;
  hideHeading?: boolean;
  onChange: (settings: WritingAiSettings) => void;
}) {
  // Pre/post tests give no AI advice; practice gives 1 to 3 rounds.
  const rounds = practice ? Math.min(3, Math.max(1, Number.isInteger(value.revisionLimit) ? value.revisionLimit : 1)) : 0;
  return <fieldset className="form-group writing-ai-settings">
    <legend className={hideHeading ? 'exam-setup-sr-only' : 'form-label'}>AI 回饋設定 {!hideHeading && <Help id="ai-settings-help">學生開始練習時會保存設定；之後修改不影響已開始的練習。</Help>}</legend>
    <p className="text-sm text-secondary">下方語言、建議主題與評分補充事項適用於英文題型。中文題型使用「中文寫作專用設定」與獨立批改服務；每位學生的所有題目共用同一組建議次數。</p>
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
      {practice ? <>
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-revision-limit">AI 建議次數</label><Help id="ai-revision-limit-help">輸入每位學生整份考卷可使用的 AI 建議次數（1～3 次）。每次建議可選不同主題。</Help></div>
      <input id="ai-revision-limit" className="form-input" type="number" min={1} max={3} step={1} required
        value={rounds}
        onChange={(event) => onChange({ ...value, revisionLimit: event.target.value === '' ? 0 : Number(event.target.value) })} />
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-scaffold-threshold">輔助及格線</label><Help id="ai-scaffold-threshold-help">第 1 題是前測，不給輔助也不給 AI 建議。之後每個活動，AI 會給流暢度、正確性、複雜度、任務完成各 0～5 分；哪一項低於這個分數，下一題就顯示那一項的輔助。</Help></div>
      <select id="ai-scaffold-threshold" className="form-input" value={value.scaffoldThreshold ?? 3}
        onChange={(event) => onChange({ ...value, scaffoldThreshold: Number(event.target.value) })}>
        {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>低於 {score} 分給輔助{score === 3 ? '（預設）' : ''}</option>)}
      </select>
      </> : <p className="mt-md text-sm text-secondary">前後測不提供 AI 建議，學生交卷後由 AI 評分 1 次。</p>}
      {Array.from({ length: rounds }, (_, index) => <div className="mt-md" key={index}>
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
    <p>整份考卷交卷評分一次。首次成功取得建議或批改時使用 1 個寫作 credit（NT$10）。</p>

    <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-score-prompt">評分補充事項</label><Help id="ai-score-prompt-help">選填。可補充評分時的教學重點；系統會保留既有評分尺度、評分欄位及所選語言。此設定適用於每次 AI 評分。</Help></div>
    <textarea id="ai-score-prompt" className="form-input" rows={4} maxLength={12000}
      placeholder="選填"
      value={value.scorePrompt} onChange={(event) => onChange({ ...value, scorePrompt: event.target.value })} />
    <details className="mt-md">
      <summary className="form-label">中文寫作專用設定</summary>
      <p className="text-sm text-secondary">中文建議與評分以繁體中文回覆。留空使用中文預設規則，不會沿用英文 Prompt。提示內容請到各題的「中文提示設定」編輯。</p>
      {Array.from({ length: rounds }, (_, index) => <div className="form-group mt-md" key={index}>
        <label className="form-label" htmlFor={`chinese-ai-revision-${index}`}>中文第 {index + 1} 次 AI 建議重點</label>
        <textarea id={`chinese-ai-revision-${index}`} className="form-input" rows={4} maxLength={12000}
          placeholder="例：檢查段落銜接，指出論述不足之處，提供中文修改例句。"
          value={value.chineseRevisionPrompts?.[index] ?? ''} onChange={event => {
            const prompts = [...(value.chineseRevisionPrompts ?? [])];
            prompts[index] = event.target.value;
            onChange({ ...value, chineseRevisionPrompts: Array.from({ length: prompts.length }, (_, i) => prompts[i] ?? '') });
          }} />
      </div>)}
      <div className="form-group mt-md">
        <label className="form-label" htmlFor="chinese-ai-score-prompt">中文評分補充事項</label>
        <textarea id="chinese-ai-score-prompt" className="form-input" rows={4} maxLength={12000}
          placeholder="例：著重切題程度、內容發展、組織連貫、詞語運用、句法與標點。"
          value={value.chineseScorePrompt ?? ''} onChange={event => onChange({ ...value, chineseScorePrompt: event.target.value })} />
      </div>
    </details>
  </fieldset>;
}
