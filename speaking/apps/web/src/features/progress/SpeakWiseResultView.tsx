import { useTranslation } from 'react-i18next';
import { SPEAKWISE_AXES, type SpeakingDa, type SpeakWiseResult } from '@speakingwise/shared';

function SpeakingGuidance({ report }: { report: SpeakingDa }) {
  const { t } = useTranslation();
  const priority = report.dimensions.reduce((a, b) => a.score <= b.score ? a : b);
  return <section className="min-w-0">
    <h3 className="font-semibold text-brand">{t('sw.tutor')}</h3>
    <p lang="zh-Hant" className="mt-1 mb-3">{report.overall_summary}</p>
    <div className="divide-y divide-line border-y border-line">
      {report.dimensions.map((row, index) => (
        <details key={row.key} open={priority.key === row.key}>
          <summary className="cursor-pointer py-3 font-medium">
            <span lang="zh-Hant">{index + 1}. {row.label}</span>
            <span className="hidden sm:inline"> · </span>
            <span className="block whitespace-nowrap text-sm sm:inline">
              {t(row.needs_support ? 'sw.support' : 'sw.mastery')} · {row.score}/{row.max_score}
            </span>
          </summary>
          <dl className="mb-4 text-sm leading-relaxed">
            <dt className="font-semibold">{t('sw.diagnosis')}</dt>
            <dd lang="zh-Hant"><q lang="en">{row.quote}</q> {row.diagnosis}</dd>
            <dt className="mt-3 font-semibold">{t(row.needs_support ? 'sw.action' : 'sw.stretch')}</dt>
            <dd lang="zh-Hant">{row.action_hint}</dd>
            <dt className="mt-3 font-semibold">{t('sw.check')}</dt>
            <dd lang="zh-Hant">{row.self_check}</dd>
          </dl>
        </details>
      ))}
    </div>
  </section>;
}

export function SpeakWiseResultView({ result, guidanceOnly = false, teacher = false }: { result: SpeakWiseResult; guidanceOnly?: boolean; teacher?: boolean }) {
  const { t } = useTranslation();
  const { status, scores, selfCheck, student, practice_only: matchTip } = result;
  const needsTeacher = status === 'review' || status === 'retest';
  const report = result.dynamicAssessment;
  const retry = !report && !needsTeacher && (status === 'ready' || Boolean(matchTip));
  const hideRubric = !teacher && (status === 'ready' || needsTeacher);
  const showLevel = !hideRubric && result.level !== undefined;
  const description = [
    result.round ? t('sw.round', { round: result.round }) : '',
    showLevel ? 'L' + result.level + ' ' + t('sw.level' + result.level) : '',
  ].filter(Boolean).join(' · ');
  return <div className="flex min-w-0 flex-col gap-4 break-words text-ink">
    {!guidanceOnly && result.baseline && <p className="font-semibold text-brand">{t('sw.baseline')}</p>}
    {needsTeacher && <div role="status" className="rounded-md border border-line p-4">
      <p className="font-semibold">{t('sw.' + status)}</p>
      {result.reason_zh && <p lang="zh-Hant" className="mt-2">{result.reason_zh}</p>}
    </div>}
    {selfCheck && !guidanceOnly && <section>
      <h3 className="font-semibold">{t(status === 'independent' ? 'sw.reflect' : 'sw.selfCheck')}</h3>
      <p lang="zh-Hant" className="mt-2">{selfCheck.check_zh}</p>
      <p lang="en" className="mt-1">{selfCheck.check_en}</p>
    </section>}
    {report && <SpeakingGuidance report={report} />}
    {status === 'independent' && !report && <p role="status" className="font-medium text-brand">{t('sw.independent')}</p>}
    {retry && <section className="flex flex-col gap-2 rounded-md bg-brand-lighter p-4">
      <h3 className="font-semibold">{t('sw.focus')}{!hideRubric && result.focus && ' · ' + result.focus + ' ' + t('sw.' + result.focus)}</h3>
      {description && <p className="text-sm text-ink-soft">{description}</p>}
      {student?.quote && <blockquote lang="en">“{student.quote}”</blockquote>}
      <p lang="zh-Hant">{student?.hint_zh ?? matchTip?.zh}</p>
      <p lang="en">{student?.hint_en ?? matchTip?.en}</p>
      {(student?.cue_en || matchTip?.cue) && <p lang="en" className="whitespace-pre-wrap font-semibold">{student?.cue_en || matchTip?.cue}</p>}
      {student && <p className="text-sm">{t(guidanceOnly ? 'sw.useHint' : 'sw.retry')}</p>}
    </section>}
    {!guidanceOnly && result.match_percent !== undefined && <section className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('sw.match')} · {result.match_percent}%</h3>
      <p>{result.errors?.length ? t('sw.diff', { words: result.reference_words, count: result.errors.length }) : t('sw.perfect')}</p>
      {!!result.errors?.length && <ol className="divide-y divide-line">
        {result.errors.map((difference, index) => <li key={index} className="flex flex-wrap gap-x-5 gap-y-1 py-2">
          <span className="min-w-32">{difference.op === 'insert' && difference.after === 0 ? t('sw.startExtra') : t('sw.' + difference.op, { n: difference.position ?? difference.after })}</span>
          {difference.expected && <span>{t('sw.expected')} <b lang="en">{difference.expected}</b></span>}
          {difference.heard && <span>{t('sw.heard')} <b lang="en">{difference.heard}</b></span>}
        </li>)}
      </ol>}
      <p className="text-sm text-ink-soft">{t('sw.notice')}</p>
    </section>}
    {!guidanceOnly && !hideRubric && scores && <section>
      <h3 className="text-xl font-semibold">{t('sw.free')} · {result.total ?? SPEAKWISE_AXES.reduce((sum, key) => sum + scores[key], 0)} / 20</h3>
      <p className="mt-1 text-sm text-ink-soft">{t('sw.scoreInfo')}</p>
      <dl className="mt-3 divide-y divide-line">
        {SPEAKWISE_AXES.map(key => {
          const evidence = result.evidence?.[key];
          return <div key={key} className="py-3">
            <dt className="font-medium">{key}　{t('sw.' + key)} · {scores[key]} / 5</dt>
            {evidence && <dd className="mt-1 text-sm">
              <blockquote lang="en">“{evidence.quote}”</blockquote>
              <p className="mt-1 text-ink-soft" lang="zh-Hant">{evidence.why_zh}</p>
            </dd>}
          </div>;
        })}
      </dl>
    </section>}
  </div>;
}
