import { useId, useMemo } from 'react';
import { renderAiFeedbackMarkup } from '../utils/aiFeedbackMarkup';
import { adviceTitleZh, parseAdviceFeedback, type AdviceBlock, type AdviceIssue } from '../utils/adviceFeedback';
import './AdviceFeedback.css';

function Issues({ issues, zh }: { issues: AdviceIssue[]; zh: boolean }) {
  const label = (enText: string, zhText: string) => (zh ? zhText : enText);
  return <ol className="advice-issues">
    {issues.map((issue, index) => <li key={index} className="advice-issue">
      {issue.original && <p className="advice-issue__change">
        <span className="advice-issue__label">{label('Original', '原文')}</span>
        <span className="advice-issue__original">{renderAiFeedbackMarkup(issue.original)}</span>
        {issue.revision && <>
          <span className="advice-issue__arrow" aria-hidden="true">→</span>
          <span className="advice-issue__label">{label('Possible revision', '可能的修改')}</span>
          <span className="advice-issue__revision">{renderAiFeedbackMarkup(issue.revision)}</span>
        </>}
      </p>}
      {issue.think && <p><span className="advice-issue__label">{label('Think about', '想一想')}</span>{renderAiFeedbackMarkup(issue.think)}</p>}
      {issue.explanation && <p><span className="advice-issue__label">{label('Why', '說明')}</span>{renderAiFeedbackMarkup(issue.explanation)}</p>}
    </li>)}
  </ol>;
}

function Block({ block, en, muted = false }: { block: AdviceBlock; en: boolean; muted?: boolean }) {
  const id = useId();
  return <div className={muted ? 'advice-block advice-block--translation' : 'advice-block'} lang={block.lang === 'ZH' ? 'zh-Hant' : block.lang === 'VI' ? 'vi' : block.lang === 'EN' ? 'en' : undefined}>
    {block.lead && <p className="advice-block__text">{renderAiFeedbackMarkup(block.lead)}</p>}
    {block.issues.length > 0 && <Issues issues={block.issues} zh={block.lang === 'ZH' || (block.lang === null && !en)} />}
    {block.checks.length > 0 && <ul className="advice-checks">
      {block.checks.map((item, index) => <li key={index}>
        {/* A translation repeats the item above it, so it gets no second checkbox. */}
        {muted ? <span>{renderAiFeedbackMarkup(item)}</span> : <label htmlFor={`${id}-${index}`}>
          <input id={`${id}-${index}`} type="checkbox" />
          <span>{renderAiFeedbackMarkup(item)}</span>
        </label>}
      </li>)}
    </ul>}
    {block.tail && <p className="advice-block__note">{renderAiFeedbackMarkup(block.tail)}</p>}
  </div>;
}

/** Structured view of one AI revision advice: headings, EN with its translation below, issue list and checklist. */
export default function AdviceFeedback({ feedback, en = false }: { feedback: string | null | undefined; en?: boolean }) {
  const sections = useMemo(() => parseAdviceFeedback(feedback), [feedback]);
  if (!sections.length) return null;
  return <div className="advice-feedback">
    {sections.map((section, index) => <section key={index} className="advice-section">
      {section.title && <h4 className="advice-section__title">
        {section.title}
        {!en && adviceTitleZh(section.title) && <span className="advice-section__title-zh">{adviceTitleZh(section.title)}</span>}
      </h4>}
      {section.pairs.map((pair, pairIndex) => <div key={pairIndex} className="advice-pair">
        <Block block={pair.primary} en={en} />
        {pair.translation && <Block block={pair.translation} en={en} muted />}
      </div>)}
    </section>)}
  </div>;
}
