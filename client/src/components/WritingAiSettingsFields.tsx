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
  // Practice sets give 0 to 2 AI advice rounds for the whole set; pre/post tests give none.
  const rounds = practice ? Math.min(2, Math.max(0, Number.isInteger(value.revisionLimit) ? value.revisionLimit : 1)) : 0;
  const setTopic = (index: number, topic: WritingAiSettings['revisionTopics'][number]) => {
    const revisionTopics = [...(value.revisionTopics ?? ['both', 'both', 'both'])];
    revisionTopics[index] = topic;
    onChange({ ...value, revisionTopics });
  };
  return <fieldset className="form-group writing-ai-settings">
    <legend className={hideHeading ? 'exam-setup-sr-only' : 'form-label'}>AI 回饋設定 {!hideHeading && <Help id="ai-settings-help">學生開始練習時會保存設定，之後修改不影響已開始的練習。</Help>}</legend>
    {practice ? <>
      <p className="text-sm text-secondary">第 1 題是前測：不給輔助，也不給 AI 建議。每題完成後，AI 依內容發展、語言複雜度、語言準確度、語用適切性四個向度各給 0 至 5 分，低於及格線的向度，下一題會出現對應的輔助（0 至 4 種）。</p>
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-scaffold-threshold">輔助及格線</label><Help id="ai-scaffold-threshold-help">某個向度的 AI 評分低於這個分數，下一題就給這個向度的輔助。</Help></div>
      <select id="ai-scaffold-threshold" className="form-input" value={value.scaffoldThreshold ?? 4}
        onChange={(event) => onChange({ ...value, scaffoldThreshold: Number(event.target.value) })}>
        {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>低於 {score} 分給輔助{score === 4 ? '（預設）' : ''}</option>)}
      </select>
      <div className="mt-md">
        <label className="form-label" htmlFor="ai-corpus-enabled">
          <input id="ai-corpus-enabled" type="checkbox" checked={value.corpusEnabled !== false}
            onChange={(event) => onChange({ ...value, corpusEnabled: event.target.checked })} /> 練習時提供語料庫查詢
        </label>
        <p className="text-sm text-secondary">學生可以查你和同班老師語料庫裡的例句與搭配詞。前測不提供。關閉後只影響重新發布後才開始的作答。</p>
      </div>
      <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-revision-limit">AI 建議次數</label><Help id="ai-revision-limit-help">整份練習卷可使用的 AI 建議次數，0 至 2 次。選 0 次就不提供 AI 建議。前測不提供。</Help></div>
      <select id="ai-revision-limit" className="form-input" value={rounds}
        onChange={(event) => onChange({ ...value, revisionLimit: Number(event.target.value) })}>
        {[0, 1, 2].map((n) => <option key={n} value={n}>{n} 次{n === 0 ? '（不提供 AI 建議）' : ''}</option>)}
      </select>
      {Array.from({ length: rounds }, (_, index) => <div className="mt-md" key={index}>
        <div className="writing-ai-settings__label"><label className="form-label" htmlFor={`ai-revision-topic-${index}`}>第 {index + 1} 次建議重點</label><Help id={`ai-topic-help-${index}`}>選擇這次 AI 建議要看文法、內容，或兩者一起。下方可再補充這次的重點。</Help></div>
        <select id={`ai-revision-topic-${index}`} className="form-input"
          value={value.revisionTopics?.[index] ?? (value.revisionPrompts[index]?.trim() ? 'custom' : 'both')}
          onChange={(event) => setTopic(index, event.target.value as WritingAiSettings['revisionTopics'][number])}>
          <option value="grammar">文法</option>
          <option value="structure">內容</option>
          <option value="both">文法＋內容</option>
          <option value="custom">自行撰寫重點</option>
        </select>
        <textarea id={`ai-revision-prompt-${index}`} aria-label={`第 ${index + 1} 次建議重點補充`} className="form-input mt-sm" rows={3} maxLength={12000}
          placeholder="選填：例如「請著重過去式和主詞動詞一致」或「請檢查是否回答了題目的每個問題」"
          value={value.revisionPrompts[index] ?? ''} onChange={(event) => {
            const revisionPrompts = [...value.revisionPrompts];
            revisionPrompts[index] = event.target.value;
            onChange({ ...value, revisionPrompts });
          }} />
      </div>)}
      <p className="text-sm text-secondary mt-md mb-md">AI 評分：學生每題可按一次「AI 評分與回饋」，依上述四個向度評分，結果決定下一題的輔助。</p>
    </> : <>
      <p>英文寫作依 A 內容發展、B 語言複雜度、C 語言準確度、D 語用適切性評量，各 0 至 5 分，合計 20 分。</p>
      <p className="text-sm text-secondary">前後測不提供提示和 AI 建議，交卷後依各題配分換算成績。</p>
    </>}
    <div className="writing-ai-settings__label"><label className="form-label" htmlFor="ai-feedback-language">評語語言</label><Help id="ai-language-help">選擇語言即可；只需填教學重點，題目、學生文章、輸出語言與必要格式由系統處理。</Help></div>
    <select id="ai-feedback-language" className="form-input" value={value.feedbackLanguagePolicy === 'student' ? 'student' : value.feedbackLanguage}
      onChange={(event) => onChange(event.target.value === 'student' ? { ...value, feedbackLanguagePolicy: 'student' } : { ...value, feedbackLanguagePolicy: 'teacher', feedbackLanguage: event.target.value as WritingAiSettings['feedbackLanguage'] })}>
      <option value="student">依學生回饋語言偏好</option>
      <option value="en-zh">英文＋繁體中文</option>
      <option value="en-vi">英文＋越南語</option>
      <option value="zh-TW">繁體中文</option>
      <option value="en">English</option>
      <option value="vi">Tiếng Việt</option>
    </select>
    {!practice && <p>整份考卷交卷評分一次。首次成功取得建議或批改時使用 1 個寫作 credit。</p>}

    <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-score-prompt">評分補充事項</label><Help id="ai-score-prompt-help">選填。可補充交卷後批改的教學重點。</Help></div>
    <textarea id="ai-score-prompt" className="form-input" rows={4} maxLength={12000}
      placeholder="選填"
      value={value.scorePrompt} onChange={(event) => onChange({ ...value, scorePrompt: event.target.value })} />
    <details className="mt-md">
      <summary className="form-label">中文寫作專用設定</summary>
      <p className="text-sm text-secondary">中文寫作使用獨立規準，建議與評分以繁體中文回覆，建議次數與上方共用。</p>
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
