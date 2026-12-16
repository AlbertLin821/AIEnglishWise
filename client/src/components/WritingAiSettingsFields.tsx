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
  const rounds = practice ? Math.min(3, Math.max(1, Number.isInteger(value.revisionLimit) ? value.revisionLimit : 1)) : 0;
  return <fieldset className="form-group writing-ai-settings">
    <legend className={hideHeading ? 'exam-setup-sr-only' : 'form-label'}>AI 回饋設定 {!hideHeading && <Help id="ai-settings-help">學生開始練習時會保存設定，之後修改不影響已開始的練習。</Help>}</legend>
    <p>英文寫作依 A 內容發展、B 語言複雜度、C 語言準確度、D 語用適切性評量，各 0 至 5 分，合計 20 分。</p>
    {practice ? <>
      <p className="text-sm text-secondary">第一道英文寫作題是獨立前測。若要練習逐稿修改，請再安排至少一道英文寫作題。系統保留學生最早的有效前測分數，每輪只給一個雙語提示。四項都達 4 分即可完成練習題，第 3 稿仍需協助時交由老師複核。交卷後另依題型計算整卷成績。</p>
      <div className="writing-ai-settings__label mt-md">
        <label className="form-label" htmlFor="efl-band">提示英文難度</label>
        <Help id="efl-band-help">這是引導問題、關鍵詞和句框使用的英文程度，不影響四項評分。</Help>
      </div>
      <select id="efl-band" className="form-input" value={value.levelBand ?? 'A2'}
        onChange={event => onChange({ ...value, levelBand: event.target.value as WritingAiSettings['levelBand'] })}>
        {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(band => <option key={band} value={band}>{band}{band === 'A2' ? '（預設）' : ''}</option>)}
      </select>
      <p className="text-sm mt-sm"><a href="/efl-toolkit/index.html" target="_blank" rel="noopener noreferrer">提示試算（另開視窗）</a></p>
    </> : <p className="text-sm text-secondary">前後測不提供提示和 AI 建議，交卷後依各題配分換算成績。英文寫作固定使用四向度評分與中文說明，下方的評語語言及補充事項不適用於英文寫作前後測。</p>}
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
    <p>整份考卷交卷評分一次。首次成功取得建議或批改時使用 1 個寫作 credit。</p>

    <div className="writing-ai-settings__label mt-md"><label className="form-label" htmlFor="ai-score-prompt">評分補充事項</label><Help id="ai-score-prompt-help">選填。可補充交卷後批改的教學重點。</Help></div>
    <textarea id="ai-score-prompt" className="form-input" rows={4} maxLength={12000}
      placeholder="選填"
      value={value.scorePrompt} onChange={(event) => onChange({ ...value, scorePrompt: event.target.value })} />
    <details className="mt-md">
      <summary className="form-label">中文寫作專用設定</summary>
      <p className="text-sm text-secondary">中文寫作使用獨立規準，建議與評分以繁體中文回覆。</p>
      {practice && <>
        <label className="form-label" htmlFor="ai-revision-limit">中文寫作建議次數（全卷共用）</label>
        <input id="ai-revision-limit" className="form-input" type="number" min={1} max={3} step={1} required
          value={rounds} onChange={event => onChange({ ...value, revisionLimit: Number(event.target.value) })} />
      </>}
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
